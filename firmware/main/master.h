#pragma once

// The Physical Master state machine (RAD Fig. 12, device-protocol.md §3–4):
// CONNECTING → CONFIG_SYNC → READY ⇄ BROADCASTING, OFFLINE_OPERATION when the
// broker is gone but the schedule and time are still good, SAFE_HOLD when time
// (or, offline, the schedule) cannot be trusted.

#include "identity.h"

#include <stdbool.h>

/** Connects to the broker and runs the device; does not return. */
void master_run(const identity_t *identity);

/** A verification window is being broadcast (the button is locked). */
bool master_window_open(void);

/** Publishes {"type": event} on `events` when connected (device-protocol.md §3.7). */
void master_report_event(const char *event);

/** Draws the current state again after a temporary screen. */
void master_request_redraw(void);

/** Fig. 12 state for the panel over USB, e.g. "READY"; NULL before master_run. */
const char *master_state(void);
