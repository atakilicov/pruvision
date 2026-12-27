#pragma once

#include <stdbool.h>
#include <stddef.h>
#include "esp_err.h"

/**
 * Starts Wi-Fi in station mode with the network of settings.h and keeps
 * reconnecting in the background. Without a network name the radio still
 * starts, so the panel can scan over USB.
 */
esp_err_t net_start(void);

/** Drops the current network and connects to the one in the settings, without a restart. */
esp_err_t net_apply(void);

/** How long there has been no network; 0 while connected. */
int net_offline_ms(void);

/** Waits up to timeout_ms for an IP address. */
bool net_wait_connected(int timeout_ms);

bool net_is_connected(void);

/** Signal strength of the current access point in dBm, 0 when not connected. */
int net_rssi(void);

/** The station's IPv4 address, "" when not connected. */
void net_ip(char *out, size_t size);

/**
 * Why the last attempt failed, for the panel: NO_AP_FOUND, AUTH_FAILED,
 * NO_NETWORK (none configured), OTHER; NULL while connected or before the first attempt.
 */
const char *net_problem(void);

typedef struct {
    char ssid[33];
    int rssi;
    bool secure;
} net_ap_t;

/**
 * Scans all channels (a few seconds) and fills `out` with the visible networks,
 * strongest first, each name once. Returns the count, or -1 on failure.
 */
int net_scan(net_ap_t *out, int max);
