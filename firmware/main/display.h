#pragma once

#include <stdbool.h>
#include "esp_err.h"

/** Brings up the GC9A01 panel and hands it to LVGL (esp_lvgl_port). */
esp_err_t display_init(void);

/** Panel and backlight off (before deep sleep) or back on. */
void display_set_power(bool on);
