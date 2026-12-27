#pragma once

// The setup commands (device-protocol.md §1.1): `info`, `scan` and `set`.
// They are the same over USB (usb_setup.c) and Bluetooth (ble_setup.c); each
// channel carries the JSON its own way and applies saved settings itself.

#include <stdbool.h>
#include "cJSON.h"

typedef enum {
    SETUP_USB,
    SETUP_BLE,
} setup_channel_t;

/**
 * Runs one request and returns the answer, with the request's `id`; the
 * caller deletes it. *saved: new network settings are stored but not yet in
 * use (restart or net_apply()). A scan takes several seconds.
 */
cJSON *setup_handle(const cJSON *request, setup_channel_t channel, bool *saved);
