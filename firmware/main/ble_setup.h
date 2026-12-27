#pragma once

// Setup over Bluetooth (device-protocol.md §1.2). While there is no Wi-Fi the
// display shows a QR code; the PRUVISION app scans it, connects over GATT and
// sets the network with the commands of setup_commands.c. The code carries a
// random 128-bit key that both sides use for AES-GCM, so only someone in front
// of the display can talk to the device, and the Wi-Fi password never goes over
// the air in the clear. The key is replaced after every phone that used it.

#include <stdint.h>
#include "esp_err.h"
#include "host/ble_gatt.h"

/** "pvs1.<serial>.<key base64url>", NUL-terminated. */
#define BLE_SETUP_PAYLOAD_MAX 72

/** The GATT service, for beacon_init(). */
const struct ble_gatt_svc_def *ble_setup_services(void);

/** Starts the setup task; call after beacon_init(). */
esp_err_t ble_setup_start(void);

/** Changes with every new code; 0 when setup over Bluetooth is not running. */
uint32_t ble_setup_generation(void);

/** Writes the text of the current code and returns its generation (0: none). */
uint32_t ble_setup_payload(char out[BLE_SETUP_PAYLOAD_MAX]);
