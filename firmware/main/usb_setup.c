#include "usb_setup.h"

#include <stdio.h>
#include <string.h>
#include "cJSON.h"
#include "driver/usb_serial_jtag.h"
#include "driver/usb_serial_jtag_vfs.h"
#include "esp_log.h"
#include "esp_system.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "identity.h"
#include "link.h"
#include "master.h"
#include "net.h"
#include "provisioning.h"
#include "settings.h"
#include "timesync.h"
#include "ui.h"

static const char *TAG = "usb_setup";

#define REQUEST_MAX     512
#define SCAN_MAX     20
#define RESTART_MS   500

static void reply(cJSON *json, int id)
{
    if (id >= 0) {
        cJSON_AddNumberToObject(json, "id", id);
    }
    char *text = cJSON_PrintUnformatted(json);
    cJSON_Delete(json);
    if (text) {
        // A leading newline ends a log line that may be half written.
        printf("\n@pv %s\n", text);
        fflush(stdout);
        cJSON_free(text);
    }
}

static void reply_error(int id, const char *error)
{
    cJSON *json = cJSON_CreateObject();
    cJSON_AddStringToObject(json, "type", "error");
    cJSON_AddStringToObject(json, "error", error);
    reply(json, id);
}

static void add_string_or_null(cJSON *json, const char *name, const char *value)
{
    if (value && value[0]) {
        cJSON_AddStringToObject(json, name, value);
    } else {
        cJSON_AddNullToObject(json, name);
    }
}

static void send_info(int id)
{
    const settings_t *settings = settings_get();
    cJSON *json = cJSON_CreateObject();
    cJSON_AddStringToObject(json, "type", "info");
    cJSON_AddStringToObject(json, "serial", identity_serial());
    cJSON_AddStringToObject(json, "firmware", FIRMWARE_VERSION);
    cJSON_AddStringToObject(json, "hwRevision", HW_REVISION);

    cJSON *wifi = cJSON_AddObjectToObject(json, "wifi");
    add_string_or_null(wifi, "ssid", settings->ssid);
    cJSON_AddBoolToObject(wifi, "connected", net_is_connected());
    char ip[16];
    net_ip(ip, sizeof(ip));
    add_string_or_null(wifi, "ip", ip);
    if (net_is_connected()) {
        cJSON_AddNumberToObject(wifi, "rssi", net_rssi());
    }
    add_string_or_null(wifi, "problem", net_problem());

    cJSON *server = cJSON_AddObjectToObject(json, "server");
    add_string_or_null(server, "apiUrl", settings->api_url);
    add_string_or_null(server, "mqttHost", settings->mqtt_host);

    char device_id[40];
    identity_device_id(device_id, sizeof(device_id));
    add_string_or_null(json, "deviceId", device_id);
    add_string_or_null(json, "pairingCode", provisioning_code());
    add_string_or_null(json, "state", master_state());
    cJSON_AddBoolToObject(json, "brokerConnected", link_is_connected());
    cJSON_AddBoolToObject(json, "timeReliable", timesync_is_reliable());
    cJSON_AddBoolToObject(json, "windowOpen", master_window_open());
    reply(json, id);
}

static void send_scan(int id)
{
    static net_ap_t found[SCAN_MAX];
    int count = net_scan(found, SCAN_MAX);
    if (count < 0) {
        reply_error(id, "SCAN_FAILED");
        return;
    }
    cJSON *json = cJSON_CreateObject();
    cJSON_AddStringToObject(json, "type", "scan");
    cJSON *networks = cJSON_AddArrayToObject(json, "networks");
    for (int i = 0; i < count; i++) {
        cJSON *network = cJSON_CreateObject();
        cJSON_AddStringToObject(network, "ssid", found[i].ssid);
        cJSON_AddNumberToObject(network, "rssi", found[i].rssi);
        cJSON_AddBoolToObject(network, "secure", found[i].secure);
        cJSON_AddItemToArray(networks, network);
    }
    reply(json, id);
}

static bool copy_field(const cJSON *request, const char *name, char *out, size_t size, bool required)
{
    const cJSON *item = cJSON_GetObjectItemCaseSensitive(request, name);
    if (!item || cJSON_IsNull(item)) {
        return !required;
    }
    if (!cJSON_IsString(item) || strlen(item->valuestring) >= size) {
        return false;
    }
    strlcpy(out, item->valuestring, size);
    return true;
}

/** {"cmd":"set","ssid","password"?,"apiUrl"?,"mqttHost"?}: stores them and restarts. */
static void apply_settings(const cJSON *request, int id)
{
    if (master_window_open()) {
        reply_error(id, "WINDOW_OPEN"); // like the button: no restart during a window
        return;
    }
    settings_t next = *settings_get();
    char ssid[sizeof(next.ssid)] = "";
    if (!copy_field(request, "ssid", ssid, sizeof(ssid), true) || ssid[0] == '\0') {
        reply_error(id, "SSID_INVALID");
        return;
    }
    // Without a password the stored one stays, but only for the same network.
    const cJSON *password = cJSON_GetObjectItemCaseSensitive(request, "password");
    if (password && !cJSON_IsNull(password)) {
        size_t len = cJSON_IsString(password) ? strlen(password->valuestring) : 0;
        if (!cJSON_IsString(password) || (len > 0 && len < 8) || len >= sizeof(next.password)) {
            reply_error(id, "PASSWORD_INVALID");
            return;
        }
        strlcpy(next.password, password->valuestring, sizeof(next.password));
    } else if (strcmp(ssid, next.ssid) != 0) {
        next.password[0] = '\0';
    }
    strlcpy(next.ssid, ssid, sizeof(next.ssid));
    if (!copy_field(request, "apiUrl", next.api_url, sizeof(next.api_url), false) ||
        (strncmp(next.api_url, "http://", 7) != 0 && strncmp(next.api_url, "https://", 8) != 0)) {
        reply_error(id, "API_URL_INVALID");
        return;
    }
    if (!copy_field(request, "mqttHost", next.mqtt_host, sizeof(next.mqtt_host), false)) {
        reply_error(id, "MQTT_HOST_INVALID");
        return;
    }
    if (settings_save(&next) != ESP_OK) {
        reply_error(id, "STORAGE_FAILED");
        return;
    }
    ESP_LOGI(TAG, "New settings: Wi-Fi \"%s\", server %s; restarting", next.ssid, next.api_url);
    cJSON *json = cJSON_CreateObject();
    cJSON_AddStringToObject(json, "type", "saved");
    reply(json, id);
    ui_show_status(UI_STEP_RESTARTING, NULL);
    vTaskDelay(pdMS_TO_TICKS(RESTART_MS));
    esp_restart();
}

static void handle_line(const char *line)
{
    cJSON *request = cJSON_Parse(line);
    if (!cJSON_IsObject(request)) {
        cJSON_Delete(request);
        return; // not for us (a terminal, stray bytes)
    }
    const cJSON *id_item = cJSON_GetObjectItemCaseSensitive(request, "id");
    int id = cJSON_IsNumber(id_item) ? id_item->valueint : -1;
    const cJSON *cmd = cJSON_GetObjectItemCaseSensitive(request, "cmd");
    const char *name = cJSON_IsString(cmd) ? cmd->valuestring : "";
    if (strcmp(name, "info") == 0) {
        send_info(id);
    } else if (strcmp(name, "scan") == 0) {
        send_scan(id);
    } else if (strcmp(name, "set") == 0) {
        apply_settings(request, id);
    } else {
        reply_error(id, "UNKNOWN_COMMAND");
    }
    cJSON_Delete(request);
}

static void setup_task(void *arg)
{
    static char line[REQUEST_MAX];
    size_t len = 0;
    bool overflow = false;
    for (;;) {
        uint8_t byte;
        if (usb_serial_jtag_read_bytes(&byte, 1, portMAX_DELAY) != 1) {
            continue;
        }
        if (byte == '\n' || byte == '\r') {
            if (len > 0 && !overflow) {
                line[len] = '\0';
                handle_line(line);
            }
            len = 0;
            overflow = false;
        } else if (len < REQUEST_MAX - 1) {
            line[len++] = (char)byte;
        } else {
            overflow = true;
        }
    }
}

esp_err_t usb_setup_start(void)
{
    usb_serial_jtag_driver_config_t config = USB_SERIAL_JTAG_DRIVER_CONFIG_DEFAULT();
    config.rx_buffer_size = 1024;
    esp_err_t err = usb_serial_jtag_driver_install(&config);
    if (err != ESP_OK) {
        return err;
    }
    // The log shares the port: with the driver installed it must write through it too.
    usb_serial_jtag_vfs_use_driver();
    return xTaskCreate(setup_task, "usb_setup", 6144, NULL, 3, NULL) == pdPASS ? ESP_OK : ESP_ERR_NO_MEM;
}
