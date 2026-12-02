#include "identity.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "esp_log.h"
#include "esp_mac.h"
#include "nvs.h"

static const char *TAG = "identity";

#define NAMESPACE "pv_identity"

static char serial[24];

void identity_init(void)
{
    uint8_t mac[6];
    ESP_ERROR_CHECK(esp_read_mac(mac, ESP_MAC_WIFI_STA));
    snprintf(serial, sizeof(serial), "PM-S3-%02X%02X%02X", mac[3], mac[4], mac[5]);
    ESP_LOGI(TAG, "Serial number %s", serial);
}

const char *identity_serial(void)
{
    return serial;
}

static char *read_string(nvs_handle_t nvs, const char *key)
{
    size_t len = 0;
    if (nvs_get_str(nvs, key, NULL, &len) != ESP_OK) {
        return NULL;
    }
    char *value = malloc(len);
    if (value && nvs_get_str(nvs, key, value, &len) != ESP_OK) {
        free(value);
        return NULL;
    }
    return value;
}

static bool read_into(nvs_handle_t nvs, const char *key, char *out, size_t size)
{
    size_t len = size;
    return nvs_get_str(nvs, key, out, &len) == ESP_OK;
}

bool identity_device_id(char *out, size_t size)
{
    out[0] = '\0';
    nvs_handle_t nvs;
    if (nvs_open(NAMESPACE, NVS_READONLY, &nvs) != ESP_OK) {
        return false;
    }
    bool ok = read_into(nvs, "device_id", out, size);
    nvs_close(nvs);
    if (!ok) {
        out[0] = '\0';
    }
    return ok;
}

bool identity_load(identity_t *out)
{
    memset(out, 0, sizeof(*out));
    nvs_handle_t nvs;
    if (nvs_open(NAMESPACE, NVS_READONLY, &nvs) != ESP_OK) {
        return false;
    }
    int32_t port = 0;
    bool ok = read_into(nvs, "device_id", out->device_id, sizeof(out->device_id)) &&
              read_into(nvs, "mqtt_host", out->mqtt_host, sizeof(out->mqtt_host)) &&
              read_into(nvs, "topic_root", out->topic_root, sizeof(out->topic_root)) &&
              nvs_get_i32(nvs, "mqtt_port", &port) == ESP_OK;
    if (ok) {
        out->mqtt_port = port;
        out->cert_pem = read_string(nvs, "cert");
        out->ca_pem = read_string(nvs, "ca");
        out->key_pem = read_string(nvs, "key");
        ok = out->cert_pem && out->ca_pem && out->key_pem;
    }
    nvs_close(nvs);
    if (!ok) {
        identity_free(out);
    }
    return ok;
}

esp_err_t identity_save(const identity_t *id)
{
    nvs_handle_t nvs;
    esp_err_t err = nvs_open(NAMESPACE, NVS_READWRITE, &nvs);
    if (err != ESP_OK) {
        return err;
    }
    if ((err = nvs_set_str(nvs, "device_id", id->device_id)) == ESP_OK &&
        (err = nvs_set_str(nvs, "mqtt_host", id->mqtt_host)) == ESP_OK &&
        (err = nvs_set_str(nvs, "topic_root", id->topic_root)) == ESP_OK &&
        (err = nvs_set_i32(nvs, "mqtt_port", id->mqtt_port)) == ESP_OK &&
        (err = nvs_set_str(nvs, "cert", id->cert_pem)) == ESP_OK &&
        (err = nvs_set_str(nvs, "ca", id->ca_pem)) == ESP_OK &&
        (err = nvs_set_str(nvs, "key", id->key_pem)) == ESP_OK) {
        err = nvs_commit(nvs);
    }
    nvs_close(nvs);
    return err;
}

esp_err_t identity_erase(void)
{
    nvs_handle_t nvs;
    esp_err_t err = nvs_open(NAMESPACE, NVS_READWRITE, &nvs);
    if (err != ESP_OK) {
        return err;
    }
    err = nvs_erase_all(nvs);
    if (err == ESP_OK) {
        err = nvs_commit(nvs);
    }
    nvs_close(nvs);
    return err;
}

void identity_free(identity_t *id)
{
    free(id->cert_pem);
    free(id->ca_pem);
    free(id->key_pem);
    id->cert_pem = id->ca_pem = id->key_pem = NULL;
}
