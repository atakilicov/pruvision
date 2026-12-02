#pragma once

// The device's identity: serial number (from the factory MAC) and, once the
// admin has claimed it (UC-14), the credentials of device-protocol.md §1,
// kept in NVS. The private key never leaves the device.

#include <stdbool.h>
#include <stddef.h>
#include "esp_err.h"

#define FIRMWARE_VERSION "0.1.0"
#define HW_REVISION      "S3-ZERO-A"

typedef struct {
    char device_id[40];
    char *cert_pem;
    char *ca_pem;
    char *key_pem;
    char mqtt_host[64];
    int mqtt_port;
    char topic_root[96];
} identity_t;

void identity_init(void);

/** e.g. PM-S3-4B1FC4 (matches ^[A-Z0-9][A-Z0-9-]{3,39}$). */
const char *identity_serial(void);

/** The device ID once claimed; false (and "") before. Cheap: no certificates are read. */
bool identity_device_id(char *out, size_t size);

/** Loads stored credentials; false when the device has not been claimed. */
bool identity_load(identity_t *out);

esp_err_t identity_save(const identity_t *id);

/** Decommissioning: forget the credentials so the device returns to Provisioning. */
esp_err_t identity_erase(void);

void identity_free(identity_t *id);
