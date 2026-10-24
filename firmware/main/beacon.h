#pragma once

// BLE broadcast of the current window token (sdd/device-protocol.md §3.2).
//
// The on-air encoding is still open (WP3), so this sends both candidates and
// the phone scans decide:
//   advertising data: flags, a 128-bit service UUID equal to the 16-byte token
//                     (rotating UUID), local name "PV"
//   scan response:    service data under the fixed PRUVISION 128-bit UUID,
//                     carrying the first 8 bytes of the token
//
// UUID text form is the token hex as 8-4-4-4-12; on air the bytes are reversed
// because BLE sends UUIDs little-endian.

#include <stdint.h>
#include "esp_err.h"
#include "tokens.h"

#define BEACON_SERVICE_UUID "0aee33cd-f46f-4fab-9f40-77fd713135c2"

/** Starts the NimBLE host and waits until it can advertise. */
esp_err_t beacon_init(void);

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
