#include "schedule.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "cJSON.h"
#include "esp_log.h"
#include "mbedtls/base64.h"

static const char *TAG = "schedule";

/** Days since 1970-01-01 of a proleptic Gregorian date (H. Hinnant's days_from_civil). */
static int64_t days_from_civil(int y, unsigned m, unsigned d)
{
    y -= m <= 2;
    const int64_t era = (y >= 0 ? y : y - 399) / 400;
    const unsigned yoe = (unsigned)(y - era * 400);
    const unsigned doy = (153 * (m + (m > 2 ? -3 : 9)) + 2) / 5 + d - 1;
    const unsigned doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    return era * 146097 + (int64_t)doe - 719468;
}

/** "2026-11-09T06:00:00.000Z" (UTC, as the API sends it) to epoch seconds. */
static bool parse_utc(const cJSON *item, time_t *out)
{
    int y, mo, d, h, mi, s;
    if (!cJSON_IsString(item) || sscanf(item->valuestring, "%d-%d-%dT%d:%d:%d", &y, &mo, &d, &h, &mi, &s) != 6) {
        return false;
    }
    *out = (time_t)(days_from_civil(y, mo, d) * 86400 + h * 3600 + mi * 60 + s);
    return true;
}

/** Copies a JSON string, cut at a UTF-8 character boundary if it does not fit; "" otherwise. */
static void copy_utf8(char *out, size_t size, const cJSON *value)
{
    out[0] = '\0';
    if (!cJSON_IsString(value)) {
        return;
    }
    size_t len = strlcpy(out, value->valuestring, size);
    if (len >= size) {
        size_t end = size - 1;
        while (end > 0 && ((unsigned char)out[end] & 0xC0) == 0x80) {
            end--; // out[end] is a continuation byte: drop the partial character
        }
        out[end] = '\0';
    }
}

static const cJSON *field(const cJSON *object, const char *name)
{
    return cJSON_GetObjectItemCaseSensitive(object, name);
}

static bool parse_session(const cJSON *json, schedule_session_t *s)
{
    const cJSON *id = field(json, "sessionId");
    const cJSON *course = field(json, "courseCode");
    const cJSON *secret = field(json, "identifierSecret");
    const cJSON *windows = field(json, "windows");
    if (!cJSON_IsString(id) || !cJSON_IsString(course) || !cJSON_IsString(secret) || !cJSON_IsArray(windows) ||
        !parse_utc(field(json, "startsAt"), &s->starts_at) || !parse_utc(field(json, "endsAt"), &s->ends_at)) {
        return false;
    }
    strlcpy(s->session_id, id->valuestring, sizeof(s->session_id));
    strlcpy(s->course_code, course->valuestring, sizeof(s->course_code));
    copy_utf8(s->course_title, sizeof(s->course_title), field(json, "courseTitle"));
    copy_utf8(s->instructor, sizeof(s->instructor), field(json, "instructorName"));
    s->qr_enabled = cJSON_IsTrue(field(json, "qrEnabled"));
    const cJSON *enrolled = field(json, "enrolled");
    s->enrolled = cJSON_IsNumber(enrolled) ? enrolled->valueint : -1;
    if (token_parse_uuid(s->session_id, s->session_id_bytes) != ESP_OK) {
        return false;
    }
    size_t secret_len = 0;
    if (mbedtls_base64_decode(s->secret, sizeof(s->secret), &secret_len, (const unsigned char *)secret->valuestring,
                              strlen(secret->valuestring)) != 0 ||
        secret_len != TOKEN_SECRET_BYTES) {
        return false;
    }

    s->window_count = 0;
    const cJSON *w;
    cJSON_ArrayForEach(w, windows)
    {
        if (s->window_count == SCHEDULE_MAX_WINDOWS) {
            break;
        }
        schedule_window_t *out = &s->windows[s->window_count];
        const cJSON *index = field(w, "index");
        if (!cJSON_IsNumber(index) || index->valueint < 0 || index->valueint > 255 ||
            !parse_utc(field(w, "startsAt"), &out->starts_at) || !parse_utc(field(w, "endsAt"), &out->ends_at)) {
            return false;
        }
        out->index = (uint8_t)index->valueint;
        s->window_count++;
    }
    return true;
}

esp_err_t schedule_parse(const char *text, size_t len, schedule_t *out)
{
    memset(out, 0, sizeof(*out));
    cJSON *json = cJSON_ParseWithLength(text, len);
    if (!json) {
        return ESP_ERR_INVALID_ARG;
    }
    esp_err_t err = ESP_ERR_INVALID_ARG;
    const cJSON *version = field(json, "scheduleVersion");
    const cJSON *room = field(json, "roomName");
    const cJSON *sessions = field(json, "sessions");
    if (!cJSON_IsNumber(version) || !cJSON_IsArray(sessions) || !parse_utc(field(json, "validUntil"), &out->valid_until)) {
        goto done;
    }
    out->version = (int64_t)version->valuedouble;
    if (cJSON_IsString(room)) {
        strlcpy(out->room_name, room->valuestring, sizeof(out->room_name));
    }

    int count = cJSON_GetArraySize(sessions);
    if (count > 0) {
        out->sessions = calloc(count, sizeof(schedule_session_t));
        if (!out->sessions) {
            err = ESP_ERR_NO_MEM;
            goto done;
        }
    }
    const cJSON *s;
    cJSON_ArrayForEach(s, sessions)
    {
        if (parse_session(s, &out->sessions[out->session_count])) {
            out->session_count++;
        } else {
            ESP_LOGW(TAG, "Skipping a malformed session");
        }
    }
    err = ESP_OK;
done:
    cJSON_Delete(json);
    if (err != ESP_OK) {
        schedule_free(out);
    }
    return err;
}

void schedule_free(schedule_t *schedule)
{
    free(schedule->sessions);
    schedule->sessions = NULL;
    schedule->session_count = 0;
}

bool schedule_is_valid(const schedule_t *schedule, time_t now)
{
    return schedule->version > 0 && now < schedule->valid_until;
}

bool schedule_active_window(const schedule_t *schedule, time_t now, const schedule_session_t **session,
                            const schedule_window_t **window)
{
    for (int i = 0; i < schedule->session_count; i++) {
        const schedule_session_t *s = &schedule->sessions[i];
        for (int j = 0; j < s->window_count; j++) {
            if (s->windows[j].starts_at <= now && now < s->windows[j].ends_at) {
                *session = s;
                *window = &s->windows[j];
                return true;
            }
        }
    }
    return false;
}

bool schedule_between_windows(const schedule_t *schedule, time_t now, const schedule_session_t **session,
                              const schedule_window_t **next, int *done)
{
    for (int i = 0; i < schedule->session_count; i++) {
        const schedule_session_t *s = &schedule->sessions[i];
        if (now < s->starts_at || now >= s->ends_at) {
            continue;
        }
        const schedule_window_t *upcoming = NULL;
        int over = 0;
        for (int j = 0; j < s->window_count; j++) {
            const schedule_window_t *w = &s->windows[j];
            if (w->ends_at <= now) {
                over++;
            } else if (w->starts_at > now && (!upcoming || w->starts_at < upcoming->starts_at)) {
                upcoming = w;
            }
        }
        if (upcoming) {
            *session = s;
            *next = upcoming;
            *done = over;
            return true;
        }
    }
    return false;
}

int schedule_window_position(const schedule_session_t *session, const schedule_window_t *window)
{
    int position = 1;
    for (int j = 0; j < session->window_count; j++) {
        if (session->windows[j].starts_at < window->starts_at) {
            position++;
        }
    }
    return position;
}

const schedule_session_t *schedule_next_session(const schedule_t *schedule, time_t now)
{
    const schedule_session_t *next = NULL;
    for (int i = 0; i < schedule->session_count; i++) {
        const schedule_session_t *s = &schedule->sessions[i];
        if (s->ends_at > now && (!next || s->starts_at < next->starts_at)) {
            next = s;
        }
    }
    return next;
}
