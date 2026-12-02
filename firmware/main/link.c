#include "link.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "esp_log.h"
#include "mqtt_client.h"
#include "settings.h"

static const char *TAG = "link";

#define MAX_MESSAGE_BYTES (16 * 1024)

static const char *const SUBSCRIPTIONS[] = {"schedule", "config/desired", "cmd", "time/res", "ota", "live"};

static esp_mqtt_client_handle_t client;
static link_handlers_t handlers;
static char topic_root[96];
static char will_topic[128];
static volatile bool connected;

// A message larger than the receive buffer arrives in several DATA events.
static char *assembly;
static char assembly_topic[64];
static int assembly_len;

static void full_topic(const char *topic, char *out, size_t size)
{
    snprintf(out, size, "%s/%s", topic_root, topic);
}

static void deliver(const char *topic, const char *data, size_t len)
{
    if (handlers.on_message) {
        handlers.on_message(topic, data, len);
    }
}

static void on_data(const esp_mqtt_event_t *event)
{
    if (event->current_data_offset == 0) {
        // The first chunk carries the topic; strip "<root>/".
        size_t root_len = strlen(topic_root);
        if (event->topic_len <= (int)root_len + 1 || strncmp(event->topic, topic_root, root_len) != 0) {
            assembly_topic[0] = '\0';
            return;
        }
        int len = event->topic_len - (int)root_len - 1;
        if (len >= (int)sizeof(assembly_topic)) {
            assembly_topic[0] = '\0';
            return;
        }
        memcpy(assembly_topic, event->topic + root_len + 1, len);
        assembly_topic[len] = '\0';

        if (event->total_data_len == event->data_len) {
            deliver(assembly_topic, event->data, event->data_len);
            return;
        }
        free(assembly);
        assembly = NULL;
        if (event->total_data_len > MAX_MESSAGE_BYTES) {
            ESP_LOGW(TAG, "Ignoring %d-byte message on %s", event->total_data_len, assembly_topic);
            return;
        }
        assembly = malloc(event->total_data_len);
        assembly_len = event->total_data_len;
    }
    if (!assembly || assembly_topic[0] == '\0' ||
        event->current_data_offset + event->data_len > assembly_len) {
        return;
    }
    memcpy(assembly + event->current_data_offset, event->data, event->data_len);
    if (event->current_data_offset + event->data_len == assembly_len) {
        deliver(assembly_topic, assembly, assembly_len);
        free(assembly);
        assembly = NULL;
    }
}

static void on_event(void *arg, esp_event_base_t base, int32_t id, void *data)
{
    esp_mqtt_event_handle_t event = data;
    switch ((esp_mqtt_event_id_t)id) {
    case MQTT_EVENT_CONNECTED:
        ESP_LOGI(TAG, "Connected to the broker");
        connected = true;
        for (size_t i = 0; i < sizeof(SUBSCRIPTIONS) / sizeof(SUBSCRIPTIONS[0]); i++) {
            char topic[128];
            full_topic(SUBSCRIPTIONS[i], topic, sizeof(topic));
            esp_mqtt_client_subscribe_single(client, topic, 1);
        }
        if (handlers.on_connected) {
            handlers.on_connected();
        }
        break;
    case MQTT_EVENT_DISCONNECTED:
        if (connected) {
            ESP_LOGW(TAG, "Disconnected from the broker");
        }
        connected = false;
        if (handlers.on_disconnected) {
            handlers.on_disconnected();
        }
        break;
    case MQTT_EVENT_DATA:
        on_data(event);
        break;
    case MQTT_EVENT_ERROR:
        if (event->error_handle && event->error_handle->error_type == MQTT_ERROR_TYPE_TCP_TRANSPORT) {
            ESP_LOGW(TAG, "Transport error: esp-tls 0x%x, TLS stack 0x%x, socket errno %d",
                     event->error_handle->esp_tls_last_esp_err, event->error_handle->esp_tls_stack_err,
                     event->error_handle->esp_transport_sock_errno);
        } else if (event->error_handle &&
                   event->error_handle->error_type == MQTT_ERROR_TYPE_CONNECTION_REFUSED) {
            ESP_LOGW(TAG, "Connection refused, code %d", event->error_handle->connect_return_code);
        }
        break;
    default:
        break;
    }
}

esp_err_t link_start(const identity_t *identity, const link_handlers_t *h)
{
    handlers = *h;
    strlcpy(topic_root, identity->topic_root, sizeof(topic_root));
    full_topic("status", will_topic, sizeof(will_topic));

    static char uri[96];
    // A broker address set over USB (the server moved) replaces the one from the claim.
    const char *host = settings_get()->mqtt_host[0] ? settings_get()->mqtt_host : identity->mqtt_host;
    snprintf(uri, sizeof(uri), "mqtts://%s:%d", host, identity->mqtt_port);
    static char client_id[40];
    strlcpy(client_id, identity->device_id, sizeof(client_id));

    const esp_mqtt_client_config_t config = {
        .broker = {
            .address.uri = uri,
            .verification.certificate = identity->ca_pem,
        },
        .credentials = {
            .client_id = client_id,
            .authentication = {
                .certificate = identity->cert_pem,
                .key = identity->key_pem,
            },
        },
        .session = {
            .protocol_ver = MQTT_PROTOCOL_V_3_1_1,
            .disable_clean_session = true,
            .keepalive = 30,
            .last_will = {
                .topic = will_topic,
                .msg = "{\"state\":\"OFFLINE\"}",
                .qos = 1,
                .retain = 0,
            },
        },
        .buffer = {
            .size = 4096,
        },
    };
    client = esp_mqtt_client_init(&config);
    if (!client) {
        return ESP_FAIL;
    }
    esp_mqtt_client_register_event(client, ESP_EVENT_ANY_ID, on_event, NULL);
    ESP_LOGI(TAG, "Connecting to %s as %s", uri, client_id);
    return esp_mqtt_client_start(client);
}

bool link_is_connected(void)
{
    return connected;
}

esp_err_t link_publish(const char *topic, const char *payload, int qos)
{
    if (!client) {
        return ESP_ERR_INVALID_STATE;
    }
    char full[128];
    full_topic(topic, full, sizeof(full));
    return esp_mqtt_client_enqueue(client, full, payload, 0, qos, 0, true) >= 0 ? ESP_OK : ESP_FAIL;
}
