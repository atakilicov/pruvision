#pragma once

#include <stdbool.h>
#include "esp_err.h"

/** Starts Wi-Fi in station mode and keeps reconnecting in the background. */
esp_err_t net_start(void);

/** Waits up to timeout_ms for an IP address. */
bool net_wait_connected(int timeout_ms);

bool net_is_connected(void);

/** Signal strength of the current access point in dBm, 0 when not connected. */
int net_rssi(void);
