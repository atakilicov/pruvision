#include "provisioning.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include "ble_setup.h"
#include "cJSON.h"
#include "esp_crt_bundle.h"
#include "esp_http_client.h"
#include "esp_log.h"
#include "esp_random.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "mbedtls/pk.h"
#include "mbedtls/x509_csr.h"
#include "net.h"
#include "nvs.h"
#include "psa/crypto.h"
#include "settings.h"
#include "ui.h"

static const char *TAG = "provisioning";

#define KEY_PEM_MAX   512
#define CSR_PEM_MAX   1024
#define RESPONSE_MAX  4096
#define RETRY_SECS    10

// Crockford base32 without I, L, O, U.
static const char CROCKFORD[] = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

// The pending enrolment (key, CSR, code) survives a restart, so a device that
// reboots between the admin's claim and its next poll still gets its certificate.
#define PENDING_NAMESPACE "pv_enrol"

// The code the display shows, for the panel over USB; empty when none.
static char shown_code[9];

static void show_code(const char *code, time_t expires_at)
{
    strlcpy(shown_code, code, sizeof(shown_code));
    ui_show_pairing(identity_serial(), code, expires_at);
}

const char *provisioning_code(void)
{
    return shown_code[0] ? shown_code : NULL;
}

static void new_pairing_code(char out[9])
{
    for (int i = 0; i < 8; i++) {
        out[i] = CROCKFORD[esp_random() % 32];
    }
    out[8] = '\0';
}

static bool load_pending(char *key_pem, char *csr_pem, char code[9])
{
    nvs_handle_t nvs;
    if (nvs_open(PENDING_NAMESPACE, NVS_READONLY, &nvs) != ESP_OK) {
        return false;
    }
    size_t key_len = KEY_PEM_MAX, csr_len = CSR_PEM_MAX, code_len = 9;
    bool ok = nvs_get_str(nvs, "key", key_pem, &key_len) == ESP_OK &&
              nvs_get_str(nvs, "csr", csr_pem, &csr_len) == ESP_OK &&
              nvs_get_str(nvs, "code", code, &code_len) == ESP_OK;
    nvs_close(nvs);
    return ok;
}

static void save_pending(const char *key_pem, const char *csr_pem, const char *code)
{
    nvs_handle_t nvs;
    if (nvs_open(PENDING_NAMESPACE, NVS_READWRITE, &nvs) != ESP_OK) {
        return;
    }
    if (nvs_set_str(nvs, "key", key_pem) != ESP_OK || nvs_set_str(nvs, "csr", csr_pem) != ESP_OK ||
        nvs_set_str(nvs, "code", code) != ESP_OK || nvs_commit(nvs) != ESP_OK) {
        ESP_LOGW(TAG, "Could not store the pending enrolment");
    }
    nvs_close(nvs);
}

static void clear_pending(void)
{
    nvs_handle_t nvs;
    if (nvs_open(PENDING_NAMESPACE, NVS_READWRITE, &nvs) == ESP_OK) {
        nvs_erase_all(nvs);
        nvs_commit(nvs);
        nvs_close(nvs);
    }
}

/** EC P-256 key pair and a CSR signed with it; both PEM. */
static esp_err_t generate_key_and_csr(char *key_pem, char *csr_pem)
{
    if (psa_crypto_init() != PSA_SUCCESS) {
        return ESP_FAIL;
    }
    psa_key_attributes_t attributes = PSA_KEY_ATTRIBUTES_INIT;
    psa_set_key_type(&attributes, PSA_KEY_TYPE_ECC_KEY_PAIR(PSA_ECC_FAMILY_SECP_R1));
    psa_set_key_bits(&attributes, 256);
    psa_set_key_usage_flags(&attributes, PSA_KEY_USAGE_SIGN_HASH | PSA_KEY_USAGE_EXPORT);
    psa_set_key_algorithm(&attributes, PSA_ALG_ECDSA(PSA_ALG_SHA_256));
    mbedtls_svc_key_id_t key_id;
    if (psa_generate_key(&attributes, &key_id) != PSA_SUCCESS) {
        return ESP_FAIL;
    }

    mbedtls_pk_context pk;
    mbedtls_pk_init(&pk);
    int rc = mbedtls_pk_copy_from_psa(key_id, &pk);
    psa_destroy_key(key_id);
    if (rc == 0) {
        rc = mbedtls_pk_write_key_pem(&pk, (unsigned char *)key_pem, KEY_PEM_MAX);
    }
    if (rc == 0) {
        char subject[48];
        snprintf(subject, sizeof(subject), "CN=%s", identity_serial());
        mbedtls_x509write_csr csr;
        mbedtls_x509write_csr_init(&csr);
        mbedtls_x509write_csr_set_md_alg(&csr, MBEDTLS_MD_SHA256);
        mbedtls_x509write_csr_set_key(&csr, &pk);
        rc = mbedtls_x509write_csr_set_subject_name(&csr, subject);
        if (rc == 0) {
            rc = mbedtls_x509write_csr_pem(&csr, (unsigned char *)csr_pem, CSR_PEM_MAX);
        }
        mbedtls_x509write_csr_free(&csr);
    }
    mbedtls_pk_free(&pk);
    if (rc != 0) {
        ESP_LOGE(TAG, "Key or CSR generation failed: -0x%04x", (unsigned)-rc);
        return ESP_FAIL;
    }
    return ESP_OK;
}

/** POSTs a JSON body; returns the HTTP status (or -1) and the NUL-terminated response. */
static int post_json(const char *path, cJSON *body, char *response, size_t response_size)
{
    char url[200];
    // "http://host:3000/" would give "//api/v1/…", which the server does not route.
    const char *base = settings_get()->api_url;
    int base_len = (int)strlen(base);
    while (base_len > 0 && base[base_len - 1] == '/') {
        base_len--;
    }
    snprintf(url, sizeof(url), "%.*s%s", base_len, base, path);
    char *payload = cJSON_PrintUnformatted(body);
    if (!payload) {
        return -1;
    }

    esp_http_client_config_t config = {
        .url = url,
        .method = HTTP_METHOD_POST,
        .timeout_ms = 10000,
        // https:// servers are checked against the bundled root CAs; without a
        // verification option esp-tls refuses every TLS connection.
        .crt_bundle_attach = esp_crt_bundle_attach,
    };
    esp_http_client_handle_t client = esp_http_client_init(&config);
    if (!client) {
        // An address that does not parse: report it like an unreachable server, never crash.
        ESP_LOGE(TAG, "Server address not usable: %s", url);
        cJSON_free(payload);
        return -1;
    }
    esp_http_client_set_header(client, "Content-Type", "application/json");
    int status = -1;
    size_t payload_len = strlen(payload);
    if (esp_http_client_open(client, payload_len) == ESP_OK &&
        esp_http_client_write(client, payload, payload_len) == (int)payload_len &&
        esp_http_client_fetch_headers(client) >= 0) {
        status = esp_http_client_get_status_code(client);
        int read = esp_http_client_read_response(client, response, response_size - 1);
        response[read > 0 ? read : 0] = '\0';
    } else {
        ESP_LOGW(TAG, "POST %s failed", url);
    }
    esp_http_client_close(client);
    esp_http_client_cleanup(client);
    cJSON_free(payload);
    return status;
}

static int json_int(const cJSON *object, const char *name, int fallback)
{
    const cJSON *item = cJSON_GetObjectItemCaseSensitive(object, name);
    return cJSON_IsNumber(item) ? item->valueint : fallback;
}

static const char *json_string(const cJSON *object, const char *name)
{
    const cJSON *item = cJSON_GetObjectItemCaseSensitive(object, name);
    return cJSON_IsString(item) ? item->valuestring : NULL;
}

/** The server did not answer; without Wi-Fi the setup code lets a phone set another network. */
static void show_unreachable(void)
{
    char payload[BLE_SETUP_PAYLOAD_MAX];
    if (!net_is_connected() && ble_setup_payload(payload)) {
        ui_show_setup(payload);
    } else {
        ui_show_status(UI_STEP_SERVER_UNREACHABLE, identity_serial());
    }
}

/** Enrolment request; returns the poll interval in seconds, or 0 on failure. */
static int enrol(const char *code, const char *csr_pem, char *response)
{
    cJSON *body = cJSON_CreateObject();
    cJSON_AddStringToObject(body, "serialNumber", identity_serial());
    cJSON_AddStringToObject(body, "pairingCode", code);
    cJSON_AddStringToObject(body, "csrPem", csr_pem);
    cJSON_AddStringToObject(body, "firmwareVersion", FIRMWARE_VERSION);
    cJSON_AddStringToObject(body, "hwRevision", HW_REVISION);
    int status = post_json("/api/v1/device-provisioning/enrolments", body, response, RESPONSE_MAX);
    cJSON_Delete(body);

    if (status == 202) {
        cJSON *json = cJSON_Parse(response);
        int poll = json_int(json, "pollAfterSeconds", 5);
        cJSON_Delete(json);
        ESP_LOGI(TAG, "Enrolled with code %s, polling every %d s", code, poll);
        return poll > 0 ? poll : 5;
    }
    shown_code[0] = '\0'; // the error screen replaces the code
    if (status == 409) {
        ESP_LOGW(TAG, "Serial %s is already registered: decommission it in the panel first", identity_serial());
        ui_show_status(UI_STEP_ALREADY_REGISTERED, identity_serial());
    } else {
        ESP_LOGW(TAG, "Enrolment failed, HTTP %d: %s", status, response);
        show_unreachable();
    }
    return 0;
}

/** Fills *out from a CLAIMED poll response; the key stays the one generated here. */
static bool read_claim(const char *response, char *key_pem, identity_t *out)
{
    cJSON *json = cJSON_Parse(response);
    const cJSON *mqtt = cJSON_GetObjectItemCaseSensitive(json, "mqtt");
    const char *device_id = json_string(json, "deviceId");
    const char *cert = json_string(json, "certificatePem");
    const char *ca = json_string(json, "caCertificatePem");
    const char *host = json_string(mqtt, "host");
    const char *topic_root = json_string(mqtt, "topicRoot");
    bool ok = device_id && cert && ca && host && topic_root;
    if (ok) {
        memset(out, 0, sizeof(*out));
        strlcpy(out->device_id, device_id, sizeof(out->device_id));
        strlcpy(out->mqtt_host, host, sizeof(out->mqtt_host));
        strlcpy(out->topic_root, topic_root, sizeof(out->topic_root));
        out->mqtt_port = json_int(mqtt, "port", 8883);
        out->cert_pem = strdup(cert);
        out->ca_pem = strdup(ca);
        out->key_pem = strdup(key_pem);
        ok = out->cert_pem && out->ca_pem && out->key_pem;
    }
    cJSON_Delete(json);
    return ok;
}

esp_err_t provisioning_run(identity_t *out)
{
    if (strlen(settings_get()->api_url) == 0) {
        ESP_LOGE(TAG, "No server address: set it in the web panel over USB");
        ui_show_status(UI_STEP_SERVER_UNREACHABLE, identity_serial());
        return ESP_ERR_INVALID_STATE;
    }
    char *key_pem = calloc(1, KEY_PEM_MAX);
    char *csr_pem = calloc(1, CSR_PEM_MAX);
    char *response = calloc(1, RESPONSE_MAX);
    if (!key_pem || !csr_pem || !response) {
        free(key_pem);
        free(csr_pem);
        free(response);
        return ESP_ERR_NO_MEM;
    }
    esp_err_t err = ESP_OK;
    char code[9] = "";
    // A pending code may already be claimed (the certificate stays available for 60 min) or still waiting.
    bool have_code = load_pending(key_pem, csr_pem, code);
    if (have_code) {
        ESP_LOGI(TAG, "Resuming the enrolment with code %s", code);
    } else {
        err = generate_key_and_csr(key_pem, csr_pem);
    }
    int poll_secs = 5;
    // The pairing screen is drawn once per code; its ring drains until the code expires.
    bool code_shown = false;
    time_t code_expires = 0; // unknown for a resumed code: full ring

    while (err == ESP_OK) {
        if (have_code) {
            char path[96];
            snprintf(path, sizeof(path), "/api/v1/device-provisioning/enrolments/%s/poll", identity_serial());
            cJSON *body = cJSON_CreateObject();
            cJSON_AddStringToObject(body, "pairingCode", code);
            int status = post_json(path, body, response, RESPONSE_MAX);
            cJSON_Delete(body);

            if (status == 200 && read_claim(response, key_pem, out)) {
                err = identity_save(out);
                if (err == ESP_OK) {
                    clear_pending();
                }
                shown_code[0] = '\0';
                ESP_LOGI(TAG, "Claimed as device %s (%s)", out->device_id, esp_err_to_name(err));
                break;
            }
            if (status == 202) {
                if (!code_shown) {
                    show_code(code, code_expires);
                    code_shown = true;
                }
                vTaskDelay(pdMS_TO_TICKS(poll_secs * 1000));
                continue;
            }
            if (status != 404) {
                ESP_LOGW(TAG, "Poll failed, HTTP %d", status);
                show_unreachable();
                shown_code[0] = '\0';
                code_shown = false; // the error screen replaced it
                vTaskDelay(pdMS_TO_TICKS(RETRY_SECS * 1000));
                continue;
            }
            // 404: the code expired (15 min); enrol again with a new one.
            ESP_LOGI(TAG, "Pairing code expired, enrolling again");
        }

        // Stored before the request, so a restart right after it keeps the code the server knows.
        new_pairing_code(code);
        save_pending(key_pem, csr_pem, code);
        int result = enrol(code, csr_pem, response);
        have_code = result > 0;
        if (have_code) {
            poll_secs = result;
            code_expires = time(NULL) + 15 * 60;
            show_code(code, code_expires);
            code_shown = true;
            vTaskDelay(pdMS_TO_TICKS(poll_secs * 1000));
        } else {
            vTaskDelay(pdMS_TO_TICKS(RETRY_SECS * 1000));
        }
    }
    memset(key_pem, 0, KEY_PEM_MAX);
    free(key_pem);
    free(csr_pem);
    free(response);
    return err;
}
