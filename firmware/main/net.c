#include "net.h"

#include <string.h>
#include "esp_event.h"
#include "esp_log.h"
#include "esp_netif.h"
#include "esp_wifi.h"
#include "freertos/FreeRTOS.h"
#include "freertos/event_groups.h"
#include "sdkconfig.h"

static const char *TAG = "net";

#define CONNECTED_BIT BIT0

static EventGroupHandle_t events;

static void on_event(void *arg, esp_event_base_t base, int32_t id, void *data)
{
    if (base == WIFI_EVENT && id == WIFI_EVENT_STA_START) {
        esp_wifi_connect();
    } else if (base == WIFI_EVENT && id == WIFI_EVENT_STA_DISCONNECTED) {
        const wifi_event_sta_disconnected_t *event = data;
        if (xEventGroupGetBits(events) & CONNECTED_BIT) {
            ESP_LOGW(TAG, "Wi-Fi lost (reason %d), reconnecting", event->reason);
        }
        xEventGroupClearBits(events, CONNECTED_BIT);
        esp_wifi_connect();
    } else if (base == IP_EVENT && id == IP_EVENT_STA_GOT_IP) {
        const ip_event_got_ip_t *event = data;
        ESP_LOGI(TAG, "Connected, IP " IPSTR, IP2STR(&event->ip_info.ip));
        xEventGroupSetBits(events, CONNECTED_BIT);
    }
}

esp_err_t net_start(void)
{
    if (strlen(CONFIG_PV_WIFI_SSID) == 0) {
        ESP_LOGE(TAG, "No Wi-Fi SSID: set CONFIG_PV_WIFI_SSID in firmware/sdkconfig.local");
        return ESP_ERR_INVALID_STATE;
    }
    events = xEventGroupCreate();
    if (!events) {
        return ESP_ERR_NO_MEM;
    }
    ESP_ERROR_CHECK(esp_netif_init());
    ESP_ERROR_CHECK(esp_event_loop_create_default());
    esp_netif_create_default_wifi_sta();

    wifi_init_config_t init = WIFI_INIT_CONFIG_DEFAULT();
    ESP_ERROR_CHECK(esp_wifi_init(&init));
    ESP_ERROR_CHECK(esp_event_handler_register(WIFI_EVENT, ESP_EVENT_ANY_ID, on_event, NULL));
    ESP_ERROR_CHECK(esp_event_handler_register(IP_EVENT, IP_EVENT_STA_GOT_IP, on_event, NULL));

    wifi_config_t config = {0};
    strlcpy((char *)config.sta.ssid, CONFIG_PV_WIFI_SSID, sizeof(config.sta.ssid));
    strlcpy((char *)config.sta.password, CONFIG_PV_WIFI_PASSWORD, sizeof(config.sta.password));
    // With several access points of the same SSID (extenders, campus Wi-Fi) take the strongest.
    config.sta.scan_method = WIFI_ALL_CHANNEL_SCAN;
    config.sta.sort_method = WIFI_CONNECT_AP_BY_SIGNAL;
    ESP_ERROR_CHECK(esp_wifi_set_mode(WIFI_MODE_STA));
    ESP_ERROR_CHECK(esp_wifi_set_config(WIFI_IF_STA, &config));
    ESP_ERROR_CHECK(esp_wifi_start());
    // Mains powered: no modem sleep, so downlink frames (MQTT pings, schedules) are not
    // held back to the DTIM period. With BLE the radio still shares time slices.
    ESP_ERROR_CHECK(esp_wifi_set_ps(WIFI_PS_NONE));
    ESP_LOGI(TAG, "Connecting to \"%s\"", CONFIG_PV_WIFI_SSID);
    return ESP_OK;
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
