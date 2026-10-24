#pragma once

// The retained `schedule` message (device-protocol.md §3.1): the room's
// Physical Master sessions for the next 7 days with their final windows.

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include <time.h>
#include "esp_err.h"
#include "tokens.h"

#define SCHEDULE_MAX_WINDOWS 12

typedef struct {
    uint8_t index;
    time_t starts_at;
    time_t ends_at;
} schedule_window_t;

typedef struct {
    char session_id[37];
    uint8_t session_id_bytes[TOKEN_SESSION_ID_BYTES];
    char course_code[24];
    char course_title[96];  // UTF-8, may be cut at a character boundary
    char instructor[64];    // empty when the schedule does not say
    time_t starts_at;
    time_t ends_at;
    bool qr_enabled;
    int enrolled;      // enrolled students; -1 when the schedule does not say
    uint8_t secret[TOKEN_SECRET_BYTES];
    int window_count;
    schedule_window_t windows[SCHEDULE_MAX_WINDOWS];
} schedule_session_t;

typedef struct {
    int64_t version;
    time_t valid_until;
    char room_name[32];
    int session_count;
    schedule_session_t *sessions;
} schedule_t;

/** Parses the JSON; on success the caller owns out->sessions (schedule_free). */
esp_err_t schedule_parse(const char *json, size_t len, schedule_t *out);

void schedule_free(schedule_t *schedule);

bool schedule_is_valid(const schedule_t *schedule, time_t now);

/** The window with starts_at <= now < ends_at, if any. */
bool schedule_active_window(const schedule_t *schedule, time_t now, const schedule_session_t **session,
                            const schedule_window_t **window);

/**
 * A session running at `now` (starts_at <= now < ends_at) that still has a window ahead:
 * the next window and how many windows are already over. For the between-windows screen.
 */
bool schedule_between_windows(const schedule_t *schedule, time_t now, const schedule_session_t **session,
                              const schedule_window_t **next, int *done);

/** 1-based position of a window within its session, for the pips. */
int schedule_window_position(const schedule_session_t *session, const schedule_window_t *window);

/** The first session that has not ended yet, or NULL. */
const schedule_session_t *schedule_next_session(const schedule_t *schedule, time_t now);
