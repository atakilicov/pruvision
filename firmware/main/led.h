#pragma once

// The board's WS2812 RGB LED mirrors the display state (round-ui-spec.md §2):
// from the back of the room it may be the only visible cue.
// Disabled by default (CONFIG_PV_STATUS_LED): led_show() then does nothing visible.

#include <stdint.h>
#include "esp_err.h"

typedef enum {
    LED_OFF,
    LED_SOLID,
    LED_PULSE,   // broadcasting: a short bright beat every 2.4 s, like the ripple
    LED_BREATHE, // Safe Hold: slow fade in and out
    LED_BLINK,   // identify: 1 Hz on/off
} led_mode_t;

esp_err_t led_init(void);

/** rgb as 0xRRGGBB; brightness is scaled down by the driver. */
void led_show(uint32_t rgb, led_mode_t mode);
