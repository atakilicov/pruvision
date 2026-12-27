#pragma once

// Screens of the round display (firmware/design/round-ui-spec.md, mock-ups in
// firmware/design/png). One ring, one hero symbol or number, short text in
// fixed slots. Each screen also sets the RGB LED to the same state colour.
//
// Times are UTC epoch seconds, shown in the local time zone (CONFIG_PV_TZ).
// NULL text leaves its slot empty; the other slots do not move.
// All functions are safe to call from any task.

#include <stdbool.h>
#include <time.h>
#include "esp_err.h"

typedef enum {
    UI_LOCALE_EN,
    UI_LOCALE_TR,
} ui_locale_t;

/**
 * Status screens of template A (spec §6.3). Wi-Fi, time, connecting and sync are progress
 * steps: they show as a softly blinking icon under the logo of the boot screen instead.
 */
typedef enum {
    UI_STEP_WIFI,                // 02a connecting to Wi-Fi (icon under the logo)
    UI_STEP_NO_WIFI,             // 02b Wi-Fi failed, retrying (detail: SSID)
    UI_STEP_SETUP_WIFI,          // 02c no network set: set it in the panel over USB (detail: serial)
    UI_STEP_TIME,                // 03 syncing time (icon under the logo)
    UI_STEP_SERVER_UNREACHABLE,  // 05a enrolment or poll failed (detail: serial)
    UI_STEP_ALREADY_REGISTERED,  // 05b 409 from the API (detail: serial)
    UI_STEP_CONNECTING,          // 06a CONNECTING, broker (icon under the logo)
    UI_STEP_SYNC,                // 06b CONFIG_SYNC (icon under the logo)
    UI_STEP_SELF_TEST_FAILED,    // 14 (detail: serial)
    UI_STEP_RESTARTING,          // 15b
    UI_STEP_POWERING_OFF,        // button held 3 s (release to turn off)
    UI_STEP_FACTORY_RESET,       // button held 10 s (release to reset)
    UI_STEP_BUTTON_LOCKED,       // button pressed while a window is open
} ui_step_t;

typedef struct {
    const char *course_code;
    const char *course_title; // shown under the code; may be empty
    const char *instructor;   // may be empty
    const char *room;
    int position;      // 1-based position of this window in the session
    int count;         // windows in the session
    time_t starts_at;
    time_t ends_at;
    bool offline;      // OFFLINE_OPERATION: orange badge, screen stays blue
    const char *qr_payload; // non-NULL: show the QR screen (10) instead of the symbol
    int present;       // students with evidence in this window
    int enrolled;      // -1: unknown, the counter is hidden
} ui_window_t;

typedef struct {
    const char *course_code;
    const char *room;
    int done;          // windows already over
    int count;
    time_t next_starts_at;
} ui_between_t;

esp_err_t ui_init(ui_locale_t locale);

void ui_set_locale(ui_locale_t locale);

/** displayMode MINIMAL: no ripple and no breathing (spec §8). */
void ui_set_minimal(bool minimal);

/** 01: boot, self-test running. */
void ui_show_boot(const char *version);

void ui_show_status(ui_step_t step, const char *detail);

/** 02d: no Wi-Fi; the QR the app scans to set the network over Bluetooth. */
void ui_show_setup(const char *qr_payload);

/** 04: the 8-character code on two lines; the ring drains until expires_at (0 = full ring). */
void ui_show_pairing(const char *serial, const char *code, time_t expires_at);

/** 07 / 08 (next_course set) / 12b (offline). */
void ui_show_ready(const char *room, const char *next_course, time_t next_start, time_t next_end, bool offline);

/** 09 / 10 (qr_payload) / 12a (offline). */
void ui_show_window(const ui_window_t *window);

/** Updates the counter of the window screen in place ("4/10"); no effect on other screens. */
void ui_set_count(int present, int enrolled);

/** 11: session running, no window open. */
void ui_show_between(const ui_between_t *between);

/** 13: Safe Hold. */
void ui_show_safe_hold(const char *room, const char *serial);

/** 15a: firmware update (future, OTA). */
void ui_show_update(int percent, const char *version);

/** 15c: flash the face white with the serial for `seconds`, then restore the screen. */
void ui_identify(const char *serial, int seconds);
/** Ends an identify early (IDENTIFY_STOP); nothing happens when none is running. */
void ui_identify_stop(void);
