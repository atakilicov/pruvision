#pragma once

// The single reset / power button (recessed pin hole under the case):
//   press < 1 s           restart
//   hold 3 s, release     turn off (deep sleep); a press turns it on again
//   hold 10 s, release    factory reset: forget the credentials, back to Provisioning
// While a verification window is broadcasting the button is locked, so a
// student cannot stop attendance. Every action is reported as an event.
// The on-board BOOT button works the same way (board.h), except for waking.

#include <stdbool.h>
#include "esp_err.h"

typedef struct {
    /** True while a window is open (button locked); NULL = never locked. */
    bool (*locked)(void);
    /** Reports BUTTON_* events to the backend when connected; may be NULL. */
    void (*report)(const char *event);
    /** Asks the owner of the screen to draw its current state again; may be NULL. */
    void (*redraw)(void);
} button_handlers_t;

esp_err_t button_start(const button_handlers_t *handlers);
