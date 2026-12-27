#include "ble_setup.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "beacon.h"
#include "cJSON.h"
#include "esp_log.h"
#include "esp_random.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include "freertos/semphr.h"
#include "freertos/task.h"
#include "host/ble_hs.h"
#include "identity.h"
#include "net.h"
#include "psa/crypto.h"
#include "setup_commands.h"
#include "tokens.h"

static const char *TAG = "ble_setup";

#define KEY_BYTES    16
#define NONCE_BYTES  12
#define TAG_BYTES    16
#define SEAL_BYTES   (NONCE_BYTES + TAG_BYTES)
#define REQUEST_MAX  512
#define ANSWER_MAX   3072
#define ANSWER_WAIT_MS 3000

// Every write and notification starts with this byte; a sealed message spans several.
#define FRAME_FIRST 0x01
#define FRAME_LAST  0x02

// Additional data of AES-GCM: an answer can never pass for a request.
static const uint8_t AAD_REQUEST[] = {'p', 'v', 's', '1', '>'};
static const uint8_t AAD_ANSWER[] = {'p', 'v', 's', '1', '<'};

#define UNPROVEN_MS   15000 // a phone that sends no valid request is disconnected
#define DONE_MS       30000 // and one that stays after the device is online
#define NO_CONNECTION BLE_HS_CONN_HANDLE_NONE

// 8bc0f41c-08a8-4f2b-ae9f-6033c7726341
static const ble_uuid128_t SERVICE = BLE_UUID128_INIT(0x41, 0x63, 0x72, 0xc7, 0x33, 0x60, 0x9f, 0xae, 0x2b, 0x4f, 0xa8, 0x08, 0x1c, 0xf4, 0xc0, 0x8b);
// d5f6dde7-c165-442b-a5f9-03f70e0e5237: requests (write)
static const ble_uuid128_t REQUEST = BLE_UUID128_INIT(0x37, 0x52, 0x0e, 0x0e, 0xf7, 0x03, 0xf9, 0xa5, 0x2b, 0x44, 0x65, 0xc1, 0xe7, 0xdd, 0xf6, 0xd5);
// e23db3c2-c61c-470d-ad1f-c4e5e487a3fa: answers (notify)
static const ble_uuid128_t ANSWER = BLE_UUID128_INIT(0xfa, 0xa3, 0x87, 0xe4, 0xe5, 0xc4, 0x1f, 0xad, 0x0d, 0x47, 0x1c, 0xc6, 0xc2, 0xb3, 0x3d, 0xe2);

typedef struct {
    uint16_t connection;
    uint16_t len;
    uint8_t *data;
} message_t;

static QueueHandle_t messages;
static SemaphoreHandle_t code_lock;
static uint8_t key_bytes[KEY_BYTES];
static uint32_t generation;

static uint16_t answer_handle;
static volatile uint16_t connection = NO_CONNECTION;
static volatile TickType_t connected_at;
static volatile bool proven;    // this phone knows the key
static volatile bool code_used; // replace the key now that its phone is gone

// Reassembly; host task only.
static uint8_t incoming[REQUEST_MAX + SEAL_BYTES];
static size_t incoming_len;
static bool incoming_open;

// ---------------------------------------------------------------- the code

static void new_code(void)
{
    xSemaphoreTake(code_lock, portMAX_DELAY);
    esp_fill_random(key_bytes, sizeof(key_bytes));
    generation++;
    xSemaphoreGive(code_lock);
}

uint32_t ble_setup_generation(void)
{
    return generation;
}

uint32_t ble_setup_payload(char out[BLE_SETUP_PAYLOAD_MAX])
{
    out[0] = '\0';
    if (!generation) {
        return 0;
    }
    char key_text[25];
    xSemaphoreTake(code_lock, portMAX_DELAY);
    size_t len = token_base64url(key_bytes, sizeof(key_bytes), key_text, sizeof(key_text));
    uint32_t current = generation;
    xSemaphoreGive(code_lock);
    if (len == 0) {
        return 0;
    }
    snprintf(out, BLE_SETUP_PAYLOAD_MAX, "pvs1.%s.%s", identity_serial(), key_text);
    return current;
}

// ---------------------------------------------------------------- AES-GCM

static bool import_key(mbedtls_svc_key_id_t *key)
{
    if (psa_crypto_init() != PSA_SUCCESS) {
        return false;
    }
    psa_key_attributes_t attributes = PSA_KEY_ATTRIBUTES_INIT;
    psa_set_key_type(&attributes, PSA_KEY_TYPE_AES);
    psa_set_key_bits(&attributes, KEY_BYTES * 8);
    psa_set_key_usage_flags(&attributes, PSA_KEY_USAGE_ENCRYPT | PSA_KEY_USAGE_DECRYPT);
    psa_set_key_algorithm(&attributes, PSA_ALG_GCM);
    return psa_import_key(&attributes, key_bytes, sizeof(key_bytes), key) == PSA_SUCCESS;
}

/** nonce || ciphertext || tag -> plaintext; false for anything not sealed with this key. */
static bool open_sealed(const uint8_t *in, size_t in_len, uint8_t *out, size_t out_size, size_t *out_len)
{
    mbedtls_svc_key_id_t key;
    if (in_len < SEAL_BYTES || !import_key(&key)) {
        return false;
    }
    psa_status_t status = psa_aead_decrypt(key, PSA_ALG_GCM, in, NONCE_BYTES, AAD_REQUEST, sizeof(AAD_REQUEST),
                                           in + NONCE_BYTES, in_len - NONCE_BYTES, out, out_size, out_len);
    psa_destroy_key(key);
    return status == PSA_SUCCESS;
}

static bool seal(const uint8_t *in, size_t in_len, uint8_t *out, size_t out_size, size_t *out_len)
{
    mbedtls_svc_key_id_t key;
    if (in_len + SEAL_BYTES > out_size || !import_key(&key)) {
        return false;
    }
    esp_fill_random(out, NONCE_BYTES);
    size_t sealed = 0;
    psa_status_t status = psa_aead_encrypt(key, PSA_ALG_GCM, out, NONCE_BYTES, AAD_ANSWER, sizeof(AAD_ANSWER), in,
                                           in_len, out + NONCE_BYTES, out_size - NONCE_BYTES, &sealed);
    psa_destroy_key(key);
    *out_len = NONCE_BYTES + sealed;
    return status == PSA_SUCCESS;
}

// ---------------------------------------------------------------- GATT

static int on_access(uint16_t conn, uint16_t attr, struct ble_gatt_access_ctxt *ctxt, void *arg)
{
    if (ctxt->op != BLE_GATT_ACCESS_OP_WRITE_CHR) {
        return BLE_ATT_ERR_UNLIKELY;
    }
    uint16_t len = OS_MBUF_PKTLEN(ctxt->om);
    uint8_t frame;
    if (len < 2 || os_mbuf_copydata(ctxt->om, 0, 1, &frame) != 0) {
        return BLE_ATT_ERR_INVALID_ATTR_VALUE_LEN;
    }
    len--;
    if (frame & FRAME_FIRST) {
        incoming_len = 0;
        incoming_open = true;
    }
    if (!incoming_open || incoming_len + len > sizeof(incoming) ||
        os_mbuf_copydata(ctxt->om, 1, len, incoming + incoming_len) != 0) {
        incoming_open = false;
        return BLE_ATT_ERR_INVALID_ATTR_VALUE_LEN;
    }
    incoming_len += len;
    if (!(frame & FRAME_LAST)) {
        return 0;
    }
    incoming_open = false;
    message_t message = {.connection = conn, .len = (uint16_t)incoming_len, .data = malloc(incoming_len)};
    if (!message.data) {
        return BLE_ATT_ERR_INSUFFICIENT_RES;
    }
    memcpy(message.data, incoming, incoming_len);
    if (xQueueSend(messages, &message, 0) != pdTRUE) {
        free(message.data);
        return BLE_ATT_ERR_INSUFFICIENT_RES;
    }
    return 0;
}

static const struct ble_gatt_svc_def SERVICES[] = {
    {
        .type = BLE_GATT_SVC_TYPE_PRIMARY,
        .uuid = &SERVICE.u,
        .characteristics =
            (struct ble_gatt_chr_def[]){
                {.uuid = &REQUEST.u, .access_cb = on_access, .flags = BLE_GATT_CHR_F_WRITE},
                {.uuid = &ANSWER.u,
                 .access_cb = on_access,
                 .flags = BLE_GATT_CHR_F_NOTIFY,
                 .val_handle = &answer_handle},
                {0},
            },
    },
    {0},
};

const struct ble_gatt_svc_def *ble_setup_services(void)
{
    return SERVICES;
}

static int on_gap_event(struct ble_gap_event *event, void *arg)
{
    if (event->type == BLE_GAP_EVENT_CONNECT && event->connect.status == 0) {
        incoming_open = false;
        proven = false;
        connected_at = xTaskGetTickCount();
        connection = event->connect.conn_handle;
        ESP_LOGI(TAG, "Phone connected");
    } else if (event->type == BLE_GAP_EVENT_DISCONNECT) {
        ESP_LOGI(TAG, "Phone disconnected");
        code_used = code_used || proven;
        connection = NO_CONNECTION;
    }
    return 0;
}

/** Notifies the sealed answer in frames that fit the connection's MTU. */
static bool send_frames(uint16_t conn, const uint8_t *data, size_t len)
{
    uint16_t mtu = ble_att_mtu(conn);
    if (mtu < 23) {
        return false;
    }
    size_t room = mtu - 3 - 1;
    TickType_t started = xTaskGetTickCount();
    for (size_t sent = 0; sent < len;) {
        size_t part = len - sent < room ? len - sent : room;
        uint8_t frame = (sent == 0 ? FRAME_FIRST : 0) | (sent + part == len ? FRAME_LAST : 0);
        struct os_mbuf *om = ble_hs_mbuf_from_flat(&frame, 1);
        if (om && os_mbuf_append(om, data + sent, part) != 0) {
            os_mbuf_free_chain(om);
            om = NULL;
        }
        // The stack takes the buffer in every case, also when it fails.
        int rc = om ? ble_gatts_notify_custom(conn, answer_handle, om) : BLE_HS_ENOMEM;
        if (rc == 0) {
            sent += part;
        } else if (rc != BLE_HS_ENOMEM || xTaskGetTickCount() - started > pdMS_TO_TICKS(ANSWER_WAIT_MS)) {
            ESP_LOGW(TAG, "Answer not sent, rc=%d", rc);
            return false;
        } else {
            vTaskDelay(pdMS_TO_TICKS(20)); // buffers are still on their way out
        }
    }
    return true;
}

static void answer(uint16_t conn, cJSON *json)
{
    static uint8_t sealed[ANSWER_MAX + SEAL_BYTES];
    char *text = cJSON_PrintUnformatted(json);
    size_t sealed_len = 0;
    if (text && seal((const uint8_t *)text, strlen(text), sealed, sizeof(sealed), &sealed_len)) {
        send_frames(conn, sealed, sealed_len);
    } else {
        ESP_LOGW(TAG, "Answer not sealed");
    }
    cJSON_free(text);
    cJSON_Delete(json);
}

// ---------------------------------------------------------------- task

static void handle(const message_t *message)
{
    static uint8_t text[REQUEST_MAX + 1];
    static double last_id;
    size_t len = 0;
    if (message->connection != connection) {
        return; // that phone is gone
    }
    if (!open_sealed(message->data, message->len, text, REQUEST_MAX, &len)) {
        ESP_LOGW(TAG, "Request not sealed with this code, disconnecting");
        ble_gap_terminate(message->connection, BLE_ERR_REM_USER_CONN_TERM);
        return;
    }
    if (!proven) {
        proven = true;
        last_id = 0;
    }
    cJSON *request = cJSON_ParseWithLength((const char *)text, len);
    memset(text, 0, sizeof(text)); // it may hold the password
    // Rising ids: a recorded request cannot be sent again.
    const cJSON *id = cJSON_GetObjectItemCaseSensitive(request, "id");
    if (!cJSON_IsNumber(id) || id->valuedouble <= last_id) {
        cJSON_Delete(request);
        return;
    }
    last_id = id->valuedouble;
    bool saved;
    answer(message->connection, setup_handle(request, SETUP_BLE, &saved));
    cJSON_Delete(request);
    if (saved) {
        // No restart: the phone stays connected and sees whether the network works.
        vTaskDelay(pdMS_TO_TICKS(200));
        esp_err_t err = net_apply();
        if (err != ESP_OK) {
            ESP_LOGW(TAG, "New network not applied: %s", esp_err_to_name(err));
        }
    }
}

static void setup_task(void *arg)
{
    for (;;) {
        message_t message;
        if (xQueueReceive(messages, &message, pdMS_TO_TICKS(500)) == pdTRUE) {
            handle(&message);
            free(message.data);
        }
        uint16_t phone = connection;
        bool online = net_is_connected();
        if (phone != NO_CONNECTION) {
            TickType_t limit = !proven ? pdMS_TO_TICKS(UNPROVEN_MS) : online ? pdMS_TO_TICKS(DONE_MS) : portMAX_DELAY;
            static TickType_t online_since;
            if (!proven || !online) {
                online_since = xTaskGetTickCount();
            }
            TickType_t since = proven ? online_since : connected_at;
            if (limit != portMAX_DELAY && xTaskGetTickCount() - since > limit) {
                ble_gap_terminate(phone, BLE_ERR_REM_USER_CONN_TERM);
            }
            continue;
        }
        if (code_used) {
            code_used = false;
            new_code();
        }
        if (online) {
            beacon_setup_stop();
        } else {
            beacon_setup_start(&SERVICE, identity_serial(), on_gap_event);
        }
    }
}

esp_err_t ble_setup_start(void)
{
    messages = xQueueCreate(2, sizeof(message_t));
    code_lock = xSemaphoreCreateMutex();
    if (!messages || !code_lock) {
        return ESP_ERR_NO_MEM;
    }
    new_code();
    if (xTaskCreate(setup_task, "ble_setup", 6144, NULL, 3, NULL) != pdPASS) {
        generation = 0;
        return ESP_ERR_NO_MEM;
    }
    return ESP_OK;
}
