#pragma once

// Provisioning (UC-14, SCN-07, device-protocol.md §1): generate a P-256 key and
// a CSR, show a pairing code, enrol with the API and poll until an admin claims
// the device in the web panel. Wi-Fi and reliable time must be up.

#include "esp_err.h"
#include "identity.h"

/** Blocks until the device is claimed; fills and saves *out. */
esp_err_t provisioning_run(identity_t *out);

/** The pairing code on the display while waiting for the admin, else NULL. */
const char *provisioning_code(void);
