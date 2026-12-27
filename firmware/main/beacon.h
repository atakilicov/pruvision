#pragma once

// BLE broadcast of the current window token (sdd/device-protocol.md §3.2).
//
//   advertising data: the fixed PRUVISION 128-bit UUID and manufacturer data
//                     (company 0xFFFF) with the first 8 token bytes; 30 bytes,
//                     everything a passive scan (iOS in the background) needs
//   scan response:    the whole token as a 128-bit UUID, local name "PV"
//
// Every token goes out from a new non-resolvable private address, so iOS,
// which coalesces a known peripheral in the background, reports each window.
// UUID text form is the token hex as 8-4-4-4-12; on air the bytes are reversed
// because BLE sends UUIDs little-endian.

#include <stdint.h>
#include "esp_err.h"
#include "host/ble_gap.h"
#include "host/ble_gatt.h"
#include "host/ble_uuid.h"
#include "tokens.h"

#define BEACON_SERVICE_UUID "0aee33cd-f46f-4fab-9f40-77fd713135c2"

/** Starts the NimBLE host with these GATT services (NULL: none) and waits until it can advertise. */
esp_err_t beacon_init(const struct ble_gatt_svc_def *services);

/**
 * Advertising TX power, as config/desired txPowerDbm (−24…20). The radio has
 * 3 dB steps up to +18 and then +20, so the nearest level at or below is used.
 * Returns the dBm actually set.
 */
int beacon_set_tx_power(int dbm);

/** Advertising interval, as config/desired advIntervalMs (100…10240); applies from the next broadcast. */
void beacon_set_interval(int ms);

/** Advertises this token until the next call or beacon_stop(). */
esp_err_t beacon_broadcast(const uint8_t token[TOKEN_BLE_BYTES]);

esp_err_t beacon_stop(void);

/**
 * Connectable advertising for setup (ble_setup.c). A window token always takes
 * precedence: nothing happens while one is broadcast, and the next broadcast
 * ends setup advertising. Does nothing when already advertising.
 */
void beacon_setup_start(const ble_uuid128_t *service, const char *name, ble_gap_event_fn *on_event);
void beacon_setup_stop(void);
