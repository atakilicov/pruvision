#pragma once

#include <stdbool.h>
#include "esp_err.h"

/** Starts SNTP; it keeps re-syncing in the background. Call after the network is up. */
esp_err_t timesync_start(void);

bool timesync_wait(int timeout_ms);

/**
 * device-protocol.md §3.6: time is reliable when SNTP synchronised within the
 * last 24 h. (The RTC branch of the rule applies once a board has an RTC.)
 * Without reliable time the device must not broadcast (SAFE_HOLD).
 */
bool timesync_is_reliable(void);
