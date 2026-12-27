#include "setup_commands.h"

#include <stdlib.h>
#include <string.h>
#include "esp_log.h"
#include "identity.h"
#include "link.h"
#include "master.h"
#include "net.h"
#include "provisioning.h"
#include "settings.h"
#include "timesync.h"

static const char *TAG = "setup";

#define SCAN_MAX 20

static cJSON *error(const char *code)
{
    cJSON *json = cJSON_CreateObject();
    cJSON_AddStringToObject(json, "type", "error");
    cJSON_AddStringToObject(json, "error", code);
    return json;
}

static void add_string_or_null(cJSON *json, const char *name, const char *value)
{
    if (value && value[0]) {
        cJSON_AddStringToObject(json, name, value);
    } else {
        cJSON_AddNullToObject(json, name);
    }
}

static cJSON *info(void)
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
    return json;
}

static cJSON *scan(void)
{
    net_ap_t *found = calloc(SCAN_MAX, sizeof(*found));
    int count = found ? net_scan(found, SCAN_MAX) : -1;
    if (count < 0) {
        free(found);
        return error("SCAN_FAILED");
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
    free(found);
    return json;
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

/** http(s)://host[:port][/path]; drops trailing slashes, as paths are appended to it. */
static bool valid_api_url(char *url)
{
    size_t scheme = strncmp(url, "http://", 7) == 0 ? 7 : strncmp(url, "https://", 8) == 0 ? 8 : 0;
    if (scheme == 0) {
        return false;
    }
    size_t len = strlen(url);
    while (len > scheme && url[len - 1] == '/') {
        url[--len] = '\0';
    }
    const char *host = url + scheme;
    // A host must come before any port or path; no spaces anywhere.
    if (host[0] == '\0' || host[0] == ':' || host[0] == '/' || strpbrk(url, " \t\r\n")) {
        return false;
    }
    return true;
}

/** A bare broker host name or IP (empty: the one from registration). The scheme and port are added in link.c. */
static bool valid_host(const char *host)
{
    return strpbrk(host, ":/ \t\r\n@") == NULL;
}

/**
 * {"cmd":"set","ssid","password"?,"apiUrl"?,"mqttHost"?}: stores them. Over
 * Bluetooth a registered device keeps its server: whoever reads the code on
 * the display may bring it back online, not point it at another server.
 */
static cJSON *set(const cJSON *request, setup_channel_t channel, bool *saved)
{
    if (master_window_open()) {
        return error("WINDOW_OPEN"); // like the button: no restart during a window
    }
    char device_id[40];
    if (channel == SETUP_BLE && identity_device_id(device_id, sizeof(device_id)) &&
        (cJSON_HasObjectItem(request, "apiUrl") || cJSON_HasObjectItem(request, "mqttHost"))) {
        return error("SERVER_LOCKED");
    }
    settings_t next = *settings_get();
    char ssid[sizeof(next.ssid)] = "";
    if (!copy_field(request, "ssid", ssid, sizeof(ssid), true) || ssid[0] == '\0') {
        return error("SSID_INVALID");
    }
    // Without a password the stored one stays, but only for the same network.
    const cJSON *password = cJSON_GetObjectItemCaseSensitive(request, "password");
    if (password && !cJSON_IsNull(password)) {
        size_t len = cJSON_IsString(password) ? strlen(password->valuestring) : 0;
        if (!cJSON_IsString(password) || (len > 0 && len < 8) || len >= sizeof(next.password)) {
            return error("PASSWORD_INVALID");
        }
        strlcpy(next.password, password->valuestring, sizeof(next.password));
    } else if (strcmp(ssid, next.ssid) != 0) {
        next.password[0] = '\0';
    }
    strlcpy(next.ssid, ssid, sizeof(next.ssid));
    if (!copy_field(request, "apiUrl", next.api_url, sizeof(next.api_url), false) || !valid_api_url(next.api_url)) {
        return error("API_URL_INVALID");
    }
    if (!copy_field(request, "mqttHost", next.mqtt_host, sizeof(next.mqtt_host), false) ||
        !valid_host(next.mqtt_host)) {
        return error("MQTT_HOST_INVALID");
    }
    if (settings_save(&next) != ESP_OK) {
        return error("STORAGE_FAILED");
    }
    ESP_LOGI(TAG, "New settings: Wi-Fi \"%s\", server %s", next.ssid, next.api_url);
    *saved = true;
    cJSON *json = cJSON_CreateObject();
    cJSON_AddStringToObject(json, "type", "saved");
    return json;
}

cJSON *setup_handle(const cJSON *request, setup_channel_t channel, bool *saved)
{
    *saved = false;
    const cJSON *cmd = cJSON_GetObjectItemCaseSensitive(request, "cmd");
    const char *name = cJSON_IsString(cmd) ? cmd->valuestring : "";
    cJSON *answer;
    if (strcmp(name, "info") == 0) {
        answer = info();
    } else if (strcmp(name, "scan") == 0) {
        answer = scan();
    } else if (strcmp(name, "set") == 0) {
        answer = set(request, channel, saved);
    } else {
        answer = error("UNKNOWN_COMMAND");
    }
    const cJSON *id = cJSON_GetObjectItemCaseSensitive(request, "id");
    if (cJSON_IsNumber(id)) {
        cJSON_AddNumberToObject(answer, "id", id->valuedouble);
    }
    return answer;
}
