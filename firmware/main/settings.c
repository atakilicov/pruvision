#include "settings.h"

#include <stdbool.h>
#include <string.h>
#include "esp_log.h"
#include "nvs.h"
#include "sdkconfig.h"

static const char *TAG = "settings";

#define NAMESPACE "pv_net"

static settings_t current;

static void read_or(bool stored, nvs_handle_t nvs, const char *key, char *out, size_t size,
                    const char *fallback)
{
    size_t len = size;
    if (!stored || nvs_get_str(nvs, key, out, &len) != ESP_OK) {
        strlcpy(out, fallback, size);
    }
}

void settings_load(void)
{
    nvs_handle_t nvs = 0;
    bool stored = nvs_open(NAMESPACE, NVS_READONLY, &nvs) == ESP_OK;
    read_or(stored, nvs, "ssid", current.ssid, sizeof(current.ssid), CONFIG_PV_WIFI_SSID);
    read_or(stored, nvs, "password", current.password, sizeof(current.password), CONFIG_PV_WIFI_PASSWORD);
    read_or(stored, nvs, "api_url", current.api_url, sizeof(current.api_url), CONFIG_PV_API_URL);
    read_or(stored, nvs, "mqtt_host", current.mqtt_host, sizeof(current.mqtt_host), "");
    if (stored) {
        nvs_close(nvs);
    }
    ESP_LOGI(TAG, "Wi-Fi \"%s\", server %s (%s)", current.ssid, current.api_url,
             stored ? "set on the device" : "from the build");
}

const settings_t *settings_get(void)
{
    return &current;
}

esp_err_t settings_save(const settings_t *s)
{
    nvs_handle_t nvs;
    esp_err_t err = nvs_open(NAMESPACE, NVS_READWRITE, &nvs);
    if (err != ESP_OK) {
        return err;
    }
    if ((err = nvs_set_str(nvs, "ssid", s->ssid)) == ESP_OK &&
        (err = nvs_set_str(nvs, "password", s->password)) == ESP_OK &&
        (err = nvs_set_str(nvs, "api_url", s->api_url)) == ESP_OK &&
        (err = nvs_set_str(nvs, "mqtt_host", s->mqtt_host)) == ESP_OK) {
        err = nvs_commit(nvs);
    }
    nvs_close(nvs);
    if (err == ESP_OK) {
        current = *s;
    }
    return err;
}
