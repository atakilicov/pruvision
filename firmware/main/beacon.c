#include "beacon.h"

#include <string.h>
#include "esp_bt.h"
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"
#include "host/ble_hs.h"
#include "host/util/util.h"
#include "nimble/nimble_port.h"
#include "nimble/nimble_port_freertos.h"
#include "services/gap/ble_svc_gap.h"
#include "services/gatt/ble_svc_gatt.h"

static const char *TAG = "beacon";

#define AD_UUID128_INCOMPLETE 0x06
#define AD_NAME_COMPLETE      0x09
#define AD_MANUFACTURER       0xFF

// Bluetooth SIG: company identifier reserved for internal use and testing.
#define COMPANY_ID_TESTING 0xFFFF
#define TOKEN_PREFIX_BYTES 8

static SemaphoreHandle_t synced;
// One advertiser for two users: window tokens (master) and setup (ble_setup.c).
static SemaphoreHandle_t adv_lock;
static bool broadcasting;
static int adv_interval_ms = 250;
static uint8_t own_addr_type;
static uint8_t service_uuid_le[16];

static void on_sync(void)
{
    if (ble_hs_util_ensure_addr(0) != 0 || ble_hs_id_infer_auto(0, &own_addr_type) != 0) {
        ESP_LOGE(TAG, "No usable BLE address");
        return;
    }
    uint8_t addr[6];
    ble_hs_id_copy_addr(own_addr_type, addr, NULL);
    ESP_LOGI(TAG, "BLE address %02X:%02X:%02X:%02X:%02X:%02X", addr[5], addr[4], addr[3], addr[2], addr[1], addr[0]);
    xSemaphoreGive(synced);
}

static void on_reset(int reason)
{
    ESP_LOGW(TAG, "NimBLE host reset, reason %d", reason);
}

static void host_task(void *param)
{
    nimble_port_run();
    nimble_port_freertos_deinit();
}

/** Big-endian UUID bytes (text order) to the little-endian order used on air. */
static void reverse16(const uint8_t in[16], uint8_t out[16])
{
    for (int i = 0; i < 16; i++) {
        out[i] = in[15 - i];
    }
}

esp_err_t beacon_init(const struct ble_gatt_svc_def *services)
{
    uint8_t uuid_be[16];
    ESP_ERROR_CHECK(token_parse_uuid(BEACON_SERVICE_UUID, uuid_be));
    reverse16(uuid_be, service_uuid_le);

    synced = xSemaphoreCreateBinary();
    adv_lock = xSemaphoreCreateMutex();
    if (!synced || !adv_lock) {
        return ESP_ERR_NO_MEM;
    }
    esp_err_t err = nimble_port_init();
    if (err != ESP_OK) {
        return err;
    }
    ble_hs_cfg.sync_cb = on_sync;
    ble_hs_cfg.reset_cb = on_reset;
    if (services) {
        ble_svc_gap_init();
        ble_svc_gatt_init();
        int rc = ble_gatts_count_cfg(services);
        if (rc == 0) {
            rc = ble_gatts_add_svcs(services);
        }
        if (rc != 0) {
            ESP_LOGE(TAG, "GATT services failed, rc=%d", rc);
            return ESP_FAIL;
        }
    }
    nimble_port_freertos_init(host_task);

    if (xSemaphoreTake(synced, pdMS_TO_TICKS(5000)) != pdTRUE) {
        ESP_LOGE(TAG, "NimBLE host did not sync");
        return ESP_ERR_TIMEOUT;
    }
    return ESP_OK;
}

int beacon_set_tx_power(int dbm)
{
    int level;
    if (dbm >= 20) {
        level = ESP_PWR_LVL_P20;
        dbm = 20;
    } else {
        if (dbm < -24) {
            dbm = -24;
        }
        if (dbm > 18) {
            dbm = 18;
        }
        level = (dbm + 24) / 3;
        dbm = level * 3 - 24;
    }
    if (esp_ble_tx_power_set(ESP_BLE_PWR_TYPE_ADV, (esp_power_level_t)level) != ESP_OK) {
        ESP_LOGE(TAG, "Setting TX power failed");
    }
    ESP_LOGI(TAG, "Advertising TX power %+d dBm", dbm);
    return dbm;
}

void beacon_set_interval(int ms)
{
    adv_interval_ms = ms < 100 ? 100 : ms > 10240 ? 10240 : ms;
}

static esp_err_t stop_advertising(void)
{
    int rc = ble_gap_adv_stop();
    return rc == 0 || rc == BLE_HS_EALREADY ? ESP_OK : ESP_FAIL;
}

static esp_err_t advertise_token(const uint8_t token[TOKEN_BLE_BYTES])
{
    // Advertising data, 30 bytes: what passive scans receive (iOS in the
    // background or with the screen off never asks for the scan response).
    // The fixed UUID lets iOS and Android filter in the background; the
    // manufacturer data carries the first 8 token bytes. No flags: a
    // non-connectable broadcaster does not need them, and they would not fit.
    uint8_t adv[31];
    size_t n = 0;
    adv[n++] = 1 + 16;
    adv[n++] = AD_UUID128_INCOMPLETE;
    memcpy(&adv[n], service_uuid_le, 16);
    n += 16;
    adv[n++] = 1 + 2 + TOKEN_PREFIX_BYTES;
    adv[n++] = AD_MANUFACTURER;
    adv[n++] = COMPANY_ID_TESTING & 0xff;
    adv[n++] = COMPANY_ID_TESTING >> 8;
    memcpy(&adv[n], token, TOKEN_PREFIX_BYTES);
    n += TOKEN_PREFIX_BYTES;

    // Scan response, for active scans: the whole token as a 128-bit UUID and the name.
    uint8_t rsp[31];
    size_t m = 0;
    rsp[m++] = 1 + 16;
    rsp[m++] = AD_UUID128_INCOMPLETE;
    reverse16(token, &rsp[m]);
    m += 16;
    rsp[m++] = 1 + 2;
    rsp[m++] = AD_NAME_COMPLETE;
    rsp[m++] = 'P';
    rsp[m++] = 'V';

    stop_advertising();

    // A new non-resolvable private address for every token: iOS reports a
    // known peripheral only once while it scans in the background, so each
    // window has to look like a new device to wake the student app again.
    ble_addr_t addr;
    int rc = ble_hs_id_gen_rnd(1, &addr);
    if (rc == 0) {
        rc = ble_hs_id_set_rnd(addr.val);
    }
    if (rc != 0) {
        ESP_LOGE(TAG, "Random address failed, rc=%d", rc);
        return ESP_FAIL;
    }

    rc = ble_gap_adv_set_data(adv, n);
    if (rc == 0) {
        rc = ble_gap_adv_rsp_set_data(rsp, m);
    }
    if (rc == 0) {
        struct ble_gap_adv_params params = {
            .conn_mode = BLE_GAP_CONN_MODE_NON,
            .disc_mode = BLE_GAP_DISC_MODE_GEN,
            .itvl_min = BLE_GAP_ADV_ITVL_MS(adv_interval_ms),
            .itvl_max = BLE_GAP_ADV_ITVL_MS(adv_interval_ms),
        };
        rc = ble_gap_adv_start(BLE_OWN_ADDR_RANDOM, NULL, BLE_HS_FOREVER, &params, NULL, NULL);
    }
    if (rc != 0) {
        ESP_LOGE(TAG, "Advertising failed, rc=%d", rc);
        return ESP_FAIL;
    }
    return ESP_OK;
}

esp_err_t beacon_broadcast(const uint8_t token[TOKEN_BLE_BYTES])
{
    xSemaphoreTake(adv_lock, portMAX_DELAY);
    esp_err_t err = advertise_token(token);
    broadcasting = err == ESP_OK;
    xSemaphoreGive(adv_lock);
    return err;
}

esp_err_t beacon_stop(void)
{
    xSemaphoreTake(adv_lock, portMAX_DELAY);
    esp_err_t err = stop_advertising();
    broadcasting = false;
    xSemaphoreGive(adv_lock);
    return err;
}

/** Connectable advertising: flags and the service UUID; the name in the scan response. */
static esp_err_t advertise_setup(const ble_uuid128_t *service, const char *name, ble_gap_event_fn *on_event)
{
    struct ble_hs_adv_fields adv = {
        .flags = BLE_HS_ADV_F_DISC_GEN | BLE_HS_ADV_F_BREDR_UNSUP,
        .uuids128 = service,
        .num_uuids128 = 1,
        .uuids128_is_complete = 1,
    };
    struct ble_hs_adv_fields rsp = {
        .name = (const uint8_t *)name,
        .name_len = strlen(name),
        .name_is_complete = 1,
    };
    const struct ble_gap_adv_params params = {
        .conn_mode = BLE_GAP_CONN_MODE_UND,
        .disc_mode = BLE_GAP_DISC_MODE_GEN,
        .itvl_min = BLE_GAP_ADV_ITVL_MS(100),
        .itvl_max = BLE_GAP_ADV_ITVL_MS(150),
    };
    int rc = ble_gap_adv_set_fields(&adv);
    if (rc == 0) {
        rc = ble_gap_adv_rsp_set_fields(&rsp);
    }
    if (rc == 0) {
        rc = ble_gap_adv_start(own_addr_type, NULL, BLE_HS_FOREVER, &params, on_event, NULL);
    }
    if (rc != 0) {
        ESP_LOGW(TAG, "Setup advertising failed, rc=%d", rc);
        return ESP_FAIL;
    }
    return ESP_OK;
}

void beacon_setup_start(const ble_uuid128_t *service, const char *name, ble_gap_event_fn *on_event)
{
    xSemaphoreTake(adv_lock, portMAX_DELAY);
    if (!broadcasting && !ble_gap_adv_active()) {
        advertise_setup(service, name, on_event);
    }
    xSemaphoreGive(adv_lock);
}

void beacon_setup_stop(void)
{
    xSemaphoreTake(adv_lock, portMAX_DELAY);
    if (!broadcasting && ble_gap_adv_active()) {
        stop_advertising();
    }
    xSemaphoreGive(adv_lock);
}
