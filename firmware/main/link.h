#pragma once

// MQTT link to the broker (device-protocol.md §2): mutual TLS with the device
// certificate, persistent session, Last Will on `status`. Topics are given
// without the pv/v1/d/{deviceId}/ root, e.g. "schedule".

#include <stdbool.h>
#include <stddef.h>
#include "esp_err.h"
#include "identity.h"

typedef struct {
    void (*on_connected)(void);
    void (*on_disconnected)(void);
    /** Called on the MQTT task with a complete message; len 0 is an empty (retained) message. */
    void (*on_message)(const char *topic, const char *data, size_t len);
} link_handlers_t;

esp_err_t link_start(const identity_t *identity, const link_handlers_t *handlers);

bool link_is_connected(void);

/** Queues a publish (non-blocking, safe from any task including the handlers). */
esp_err_t link_publish(const char *topic, const char *payload, int qos);
