#include "net.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "esp_event.h"
#include "esp_log.h"
#include "esp_netif.h"
#include "esp_wifi.h"
#include "freertos/FreeRTOS.h"
#include "freertos/event_groups.h"
#include "freertos/task.h"
#include "settings.h"

static const char *TAG = "net";

#define CONNECTED_BIT BIT0

static EventGroupHandle_t events;
static esp_netif_t *netif;
static bool configured;
// While a scan runs or the network changes the station must not be connecting, so reconnects wait.
static volatile bool on_hold;
static volatile TickType_t offline_since;
static volatile int last_reason;
static volatile bool started;

static void on_event(void *arg, esp_event_base_t base, int32_t id, void *data)
{
    if (base == WIFI_EVENT && id == WIFI_EVENT_STA_START) {
        if (configured) {
            esp_wifi_connect();
        }
    } else if (base == WIFI_EVENT && id == WIFI_EVENT_STA_DISCONNECTED) {
        const wifi_event_sta_disconnected_t *event = data;
        if (xEventGroupGetBits(events) & CONNECTED_BIT) {
            offline_since = xTaskGetTickCount();
            ESP_LOGW(TAG, "Wi-Fi lost (reason %d), reconnecting", event->reason);
        }
        if (!on_hold) {
            last_reason = event->reason;
        }
        xEventGroupClearBits(events, CONNECTED_BIT);
        if (configured && !on_hold) {
            esp_wifi_connect();
        }
    } else if (base == IP_EVENT && id == IP_EVENT_STA_GOT_IP) {
        const ip_event_got_ip_t *event = data;
        ESP_LOGI(TAG, "Connected, IP " IPSTR, IP2STR(&event->ip_info.ip));
        last_reason = 0;
        xEventGroupSetBits(events, CONNECTED_BIT);
    }
}

/** The station's configuration from the settings. */
static esp_err_t configure(void)
{
    const settings_t *settings = settings_get();
    wifi_config_t config = {0};
    // Both fields need not end in NUL: a 32-byte SSID and a 64-digit hex PSK
    // fill them completely, and strlcpy would cut off the last character.
    memcpy(config.sta.ssid, settings->ssid, strnlen(settings->ssid, sizeof(config.sta.ssid)));
    memcpy(config.sta.password, settings->password, strnlen(settings->password, sizeof(config.sta.password)));
    // With several access points of the same SSID (extenders, campus Wi-Fi) take the strongest.
    config.sta.scan_method = WIFI_ALL_CHANNEL_SCAN;
    config.sta.sort_method = WIFI_CONNECT_AP_BY_SIGNAL;
    return esp_wifi_set_config(WIFI_IF_STA, &config);
}

esp_err_t net_start(void)
{
    const settings_t *settings = settings_get();
    configured = strlen(settings->ssid) > 0;
    offline_since = xTaskGetTickCount();
    if (!configured) {
        ESP_LOGW(TAG, "No Wi-Fi network: set one from the app or the web panel");
    }
    events = xEventGroupCreate();
    if (!events) {
        return ESP_ERR_NO_MEM;
    }
    ESP_ERROR_CHECK(esp_netif_init());
    ESP_ERROR_CHECK(esp_event_loop_create_default());
    netif = esp_netif_create_default_wifi_sta();

    wifi_init_config_t init = WIFI_INIT_CONFIG_DEFAULT();
    ESP_ERROR_CHECK(esp_wifi_init(&init));
    ESP_ERROR_CHECK(esp_event_handler_register(WIFI_EVENT, ESP_EVENT_ANY_ID, on_event, NULL));
    ESP_ERROR_CHECK(esp_event_handler_register(IP_EVENT, IP_EVENT_STA_GOT_IP, on_event, NULL));

    ESP_ERROR_CHECK(esp_wifi_set_mode(WIFI_MODE_STA));
    ESP_ERROR_CHECK(configure());
    ESP_ERROR_CHECK(esp_wifi_start());
    // Mains powered: no modem sleep, so downlink frames (MQTT pings, schedules) are not
    // held back to the DTIM period. With BLE the radio still shares time slices.
    ESP_ERROR_CHECK(esp_wifi_set_ps(WIFI_PS_NONE));
    started = true;
    if (configured) {
        ESP_LOGI(TAG, "Connecting to \"%s\"", settings->ssid);
    }
    return ESP_OK;
}

esp_err_t net_apply(void)
{
    if (!started) {
        return ESP_ERR_INVALID_STATE;
    }
    on_hold = true;
    esp_wifi_disconnect();
    vTaskDelay(pdMS_TO_TICKS(300)); // the disconnect event of the old network
    esp_err_t err = configure();
    configured = settings_get()->ssid[0] != '\0';
    last_reason = 0;
    on_hold = false;
    if (err == ESP_OK && configured) {
        ESP_LOGI(TAG, "Connecting to \"%s\"", settings_get()->ssid);
        err = esp_wifi_connect();
    }
    return err;
}

int net_offline_ms(void)
{
    if (!started || net_is_connected()) {
        return 0;
    }
    return (int)pdTICKS_TO_MS(xTaskGetTickCount() - offline_since);
}

bool net_wait_connected(int timeout_ms)
{
    return events && (xEventGroupWaitBits(events, CONNECTED_BIT, pdFALSE, pdTRUE, pdMS_TO_TICKS(timeout_ms)) &
                      CONNECTED_BIT);
}

bool net_is_connected(void)
{
    return events && (xEventGroupGetBits(events) & CONNECTED_BIT);
}

int net_rssi(void)
{
    int rssi = 0;
    return net_is_connected() && esp_wifi_sta_get_rssi(&rssi) == ESP_OK ? rssi : 0;
}

void net_ip(char *out, size_t size)
{
    esp_netif_ip_info_t info;
    if (net_is_connected() && esp_netif_get_ip_info(netif, &info) == ESP_OK) {
        snprintf(out, size, IPSTR, IP2STR(&info.ip));
    } else if (size > 0) {
        out[0] = '\0';
    }
}

const char *net_problem(void)
{
    if (!settings_get()->ssid[0]) {
        return "NO_NETWORK";
    }
    switch (last_reason) {
    case 0:
        return NULL;
    case WIFI_REASON_NO_AP_FOUND:
    case WIFI_REASON_NO_AP_FOUND_W_COMPATIBLE_SECURITY:
    case WIFI_REASON_NO_AP_FOUND_IN_AUTHMODE_THRESHOLD:
    case WIFI_REASON_NO_AP_FOUND_IN_RSSI_THRESHOLD:
        return "NO_AP_FOUND";
    case WIFI_REASON_AUTH_FAIL:
    case WIFI_REASON_4WAY_HANDSHAKE_TIMEOUT:
    case WIFI_REASON_HANDSHAKE_TIMEOUT:
    case WIFI_REASON_MIC_FAILURE:
        return "AUTH_FAILED";
    default:
        return "OTHER";
    }
}

static int by_signal(const void *a, const void *b)
{
    return ((const net_ap_t *)b)->rssi - ((const net_ap_t *)a)->rssi;
}

int net_scan(net_ap_t *out, int max)
{
    // Asked over USB right after a restart, the radio may still be starting.
    for (int i = 0; !started && i < 50; i++) {
        vTaskDelay(pdMS_TO_TICKS(100));
    }
    if (!started) {
        return -1;
    }
    bool connected = net_is_connected();
    if (!connected) {
        // A connection attempt in progress makes the scan fail with ESP_ERR_WIFI_STATE.
        on_hold = true;
        esp_wifi_disconnect();
        vTaskDelay(pdMS_TO_TICKS(200));
    }
    const wifi_scan_config_t config = {.show_hidden = false};
    esp_err_t err = ESP_FAIL;
    for (int attempt = 0; attempt < 5; attempt++) {
        err = esp_wifi_scan_start(&config, true);
        if (err != ESP_ERR_WIFI_STATE) {
            break;
        }
        vTaskDelay(pdMS_TO_TICKS(300));
    }
    int count = -1;
    if (err == ESP_OK) {
        uint16_t found = 0;
        esp_wifi_scan_get_ap_num(&found);
        wifi_ap_record_t *records = found ? calloc(found, sizeof(*records)) : NULL;
        if (found && !records) {
            esp_wifi_clear_ap_list();
        } else {
            if (found) {
                esp_wifi_scan_get_ap_records(&found, records);
            }
            count = 0;
            // Records come strongest first; keep the first of each name.
            for (int i = 0; i < found && count < max; i++) {
                const char *ssid = (const char *)records[i].ssid;
                if (ssid[0] == '\0') {
                    continue;
                }
                bool seen = false;
                for (int j = 0; j < count && !seen; j++) {
                    seen = strcmp(out[j].ssid, ssid) == 0;
                }
                if (!seen) {
                    strlcpy(out[count].ssid, ssid, sizeof(out[count].ssid));
                    out[count].rssi = records[i].rssi;
                    out[count].secure = records[i].authmode != WIFI_AUTH_OPEN;
                    count++;
                }
            }
            qsort(out, count, sizeof(*out), by_signal);
        }
        free(records);
    } else {
        ESP_LOGW(TAG, "Scan failed: %s", esp_err_to_name(err));
    }
    if (!connected) {
        on_hold = false;
        if (configured) {
            esp_wifi_connect();
        }
    }
    return count;
}
