#pragma once

// Network settings: the Wi-Fi network and the PRUVISION server. They are set
// from the web panel over USB (usb_setup.c) or from the instructor's phone over
// Bluetooth (ble_setup.c) and kept in NVS; until then the
// development values of the build (sdkconfig.local) apply. A factory reset
// erases them along with the credentials.

#include "esp_err.h"

typedef struct {
    char ssid[33];
    char password[65];
    /** Base URL for provisioning, e.g. http://192.168.1.20:3000. */
    char api_url[128];
    /** Broker host; empty = the one the device received when it was claimed. */
    char mqtt_host[64];
} settings_t;

/** Reads NVS once at start; missing values come from the build. */
void settings_load(void);

const settings_t *settings_get(void);

/** Stores all fields; they apply after a restart, the Wi-Fi network also with net_apply(). */
esp_err_t settings_save(const settings_t *settings);
