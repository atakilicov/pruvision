#include "master.h"

#include <stdio.h>
#include <string.h>
#include <sys/time.h>
#include "beacon.h"
#include "ble_setup.h"
#include "cJSON.h"
#include "esp_log.h"
#include "esp_system.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"
#include "freertos/task.h"
#include "link.h"
#include "net.h"
#include "schedule.h"
#include "timesync.h"
#include "tokens.h"
#include "ui.h"

static const char *TAG = "master";

#define STATUS_PERIOD_SECS 60
// A short Wi-Fi gap does not replace the screen with the setup code.
#define SETUP_AFTER_MS     10000

typedef enum {
    STATE_CONNECTING,
    STATE_CONFIG_SYNC,
    STATE_READY,
    STATE_BROADCASTING,
    STATE_OFFLINE_OPERATION,
    STATE_SAFE_HOLD,
} state_t;

static const char *const STATE_NAMES[] = {
    [STATE_CONNECTING] = "CONNECTING",
    [STATE_CONFIG_SYNC] = "CONFIG_SYNC",
    [STATE_READY] = "READY",
    [STATE_BROADCASTING] = "BROADCASTING",
    [STATE_OFFLINE_OPERATION] = "OFFLINE_OPERATION",
    [STATE_SAFE_HOLD] = "SAFE_HOLD",
};

// Shared between the MQTT task (writers) and the master loop (reader).
static SemaphoreHandle_t lock;
static schedule_t schedule;
static int config_version;
static int tx_power_dbm = 4;
static int adv_interval_ms = 250;
static ui_locale_t locale = UI_LOCALE_EN;
static bool minimal_display;
static volatile bool decommissioned;
// Set by the REBOOT command; the master loop restarts (see on_command).
static volatile bool reboot_requested;
static volatile bool identify_requested;
static volatile bool identify_stop_requested;
static volatile bool window_open;
static volatile bool redraw_requested;
static volatile bool status_requested;

// Live counter of the open window (device-protocol §3.9); guarded by `lock`.
static char live_session[37];
static int live_window = -1;
static int live_present;
static int live_enrolled = -1;

static state_t state = STATE_CONNECTING;
static volatile bool running;
static uint32_t time_seq;

// ---------------------------------------------------------------- messages

static void publish_json(const char *topic, cJSON *json, int qos)
{
    char *text = cJSON_PrintUnformatted(json);
    if (text) {
        link_publish(topic, text, qos);
        cJSON_free(text);
    }
    cJSON_Delete(json);
}

static void publish_status(void)
{
    xSemaphoreTake(lock, portMAX_DELAY);
    int64_t version = schedule.version;
    int config = config_version;
    xSemaphoreGive(lock);

    cJSON *json = cJSON_CreateObject();
    cJSON_AddStringToObject(json, "state", STATE_NAMES[state]);
    cJSON_AddStringToObject(json, "firmwareVersion", FIRMWARE_VERSION);
    cJSON_AddNumberToObject(json, "configVersion", config);
    if (version > 0) {
        cJSON_AddNumberToObject(json, "scheduleVersion", (double)version);
    }
    cJSON_AddStringToObject(json, "timeSource", timesync_is_reliable() ? "SNTP" : "NONE");
    publish_json("status", json, 1);
    ESP_LOGI(TAG, "Status %s, Wi-Fi %d dBm", STATE_NAMES[state], net_rssi());
}

static int64_t now_ms(void)
{
    struct timeval tv;
    gettimeofday(&tv, NULL);
    return (int64_t)tv.tv_sec * 1000 + tv.tv_usec / 1000;
}

static void request_time(void)
{
    cJSON *json = cJSON_CreateObject();
    cJSON_AddNumberToObject(json, "seq", ++time_seq);
    cJSON_AddNumberToObject(json, "deviceTs", (double)now_ms());
    publish_json("time/req", json, 0);
}

static void on_schedule(const char *data, size_t len)
{
    if (len == 0) {
        // An empty retained schedule means the device was decommissioned (§2).
        ESP_LOGW(TAG, "Empty schedule: decommissioned");
        decommissioned = true;
        return;
    }
    schedule_t parsed;
    if (schedule_parse(data, len, &parsed) != ESP_OK) {
        ESP_LOGW(TAG, "Ignoring a malformed schedule");
        return;
    }
    xSemaphoreTake(lock, portMAX_DELAY);
    schedule_free(&schedule);
    schedule = parsed;
    xSemaphoreGive(lock);
    ESP_LOGI(TAG, "Schedule %lld: %d session(s), room %s", parsed.version, parsed.session_count,
             parsed.room_name[0] ? parsed.room_name : "-");
    status_requested = true;
}

static void on_config(const char *data, size_t len)
{
    cJSON *json = cJSON_ParseWithLength(data, len);
    const cJSON *version = cJSON_GetObjectItemCaseSensitive(json, "configVersion");
    if (!cJSON_IsNumber(version)) {
        cJSON_Delete(json);
        return;
    }
    const cJSON *tx = cJSON_GetObjectItemCaseSensitive(json, "txPowerDbm");
    const cJSON *interval = cJSON_GetObjectItemCaseSensitive(json, "advIntervalMs");
    const cJSON *lang = cJSON_GetObjectItemCaseSensitive(json, "locale");
    const cJSON *display = cJSON_GetObjectItemCaseSensitive(json, "displayMode");

    xSemaphoreTake(lock, portMAX_DELAY);
    config_version = version->valueint;
    if (cJSON_IsNumber(tx)) {
        tx_power_dbm = tx->valueint;
    }
    if (cJSON_IsNumber(interval)) {
        adv_interval_ms = interval->valueint;
    }
    if (cJSON_IsString(lang)) {
        locale = strcmp(lang->valuestring, "TR") == 0 ? UI_LOCALE_TR : UI_LOCALE_EN;
    }
    if (cJSON_IsString(display)) {
        minimal_display = strcmp(display->valuestring, "MINIMAL") == 0;
    }
    xSemaphoreGive(lock);
    cJSON_Delete(json);

    ESP_LOGI(TAG, "Config %d: tx %d dBm, interval %d ms, locale %s", version->valueint, tx_power_dbm,
             adv_interval_ms, locale == UI_LOCALE_TR ? "TR" : "EN");
    cJSON *reported = cJSON_CreateObject();
    cJSON_AddNumberToObject(reported, "configVersion", version->valueint);
    publish_json("config/reported", reported, 1);
}

static void ack_command(const char *cmd_id, const char *error)
{
    cJSON *json = cJSON_CreateObject();
    cJSON_AddStringToObject(json, "cmdId", cmd_id);
    cJSON_AddStringToObject(json, "result", error ? "ERROR" : "OK");
    if (error) {
        cJSON_AddStringToObject(json, "error", error);
    }
    publish_json("cmd/ack", json, 1);
}

static void on_command(const char *data, size_t len)
{
    cJSON *json = cJSON_ParseWithLength(data, len);
    const cJSON *id = cJSON_GetObjectItemCaseSensitive(json, "cmdId");
    const cJSON *type = cJSON_GetObjectItemCaseSensitive(json, "type");
    if (!cJSON_IsString(id) || !cJSON_IsString(type)) {
        cJSON_Delete(json);
        return;
    }
    ESP_LOGI(TAG, "Command %s", type->valuestring);
    if (strcmp(type->valuestring, "RESYNC") == 0) {
        // Retained schedule and config arrive again on every connection; here: time and status.
        request_time();
        status_requested = true;
        ack_command(id->valuestring, NULL);
    } else if (strcmp(type->valuestring, "REBOOT") == 0) {
        // Not restarted here: esp-mqtt sends the PUBACK only after this handler
        // returns. Without it the broker keeps the command in the persistent
        // session and delivers it again on every connect (a reboot loop).
        ack_command(id->valuestring, NULL);
        reboot_requested = true;
    } else if (strcmp(type->valuestring, "IDENTIFY") == 0) {
        // The display and LED flash; the master loop starts it so LVGL is not driven from here.
        identify_requested = true;
        identify_stop_requested = false;
        ack_command(id->valuestring, NULL);
    } else if (strcmp(type->valuestring, "IDENTIFY_STOP") == 0) {
        identify_requested = false;
        identify_stop_requested = true;
        ack_command(id->valuestring, NULL);
    } else {
        // SESSION_* are reserved: pauses and ends already arrive as a new schedule.
        ack_command(id->valuestring, "unsupported");
    }
    cJSON_Delete(json);
}

static void on_time(const char *data, size_t len)
{
    cJSON *json = cJSON_ParseWithLength(data, len);
    const cJSON *device_ts = cJSON_GetObjectItemCaseSensitive(json, "deviceTs");
    const cJSON *server_ts = cJSON_GetObjectItemCaseSensitive(json, "serverTs");
    if (cJSON_IsNumber(device_ts) && cJSON_IsNumber(server_ts)) {
        int64_t sent = (int64_t)device_ts->valuedouble;
        int64_t received = now_ms();
        int64_t drift = (int64_t)server_ts->valuedouble - (sent + received) / 2;
        ESP_LOGI(TAG, "Clock drift against the server: %lld ms (round trip %lld ms)", drift, received - sent);
    }
    cJSON_Delete(json);
}

/** `live`: students with evidence in the open window; stale windows are ignored when shown. */
static void on_live(const char *data, size_t len)
{
    cJSON *json = cJSON_ParseWithLength(data, len);
    if (!json) {
        return;
    }
    const cJSON *session = cJSON_GetObjectItemCaseSensitive(json, "sessionId");
    const cJSON *window = cJSON_GetObjectItemCaseSensitive(json, "windowIndex");
    const cJSON *present = cJSON_GetObjectItemCaseSensitive(json, "present");
    const cJSON *enrolled = cJSON_GetObjectItemCaseSensitive(json, "enrolled");
    if (cJSON_IsString(session) && cJSON_IsNumber(window) && cJSON_IsNumber(present) && cJSON_IsNumber(enrolled)) {
        xSemaphoreTake(lock, portMAX_DELAY);
        strlcpy(live_session, session->valuestring, sizeof(live_session));
        live_window = window->valueint;
        live_present = present->valueint;
        live_enrolled = enrolled->valueint;
        xSemaphoreGive(lock);
    }
    cJSON_Delete(json);
}

/** The counter for this window: the latest `live` message for it, else 0 of the schedule's count. */
static void window_count(const schedule_session_t *session, const schedule_window_t *window, int *present,
                         int *enrolled)
{
    if (live_window == window->index && strcmp(live_session, session->session_id) == 0) {
        *present = live_present;
        *enrolled = live_enrolled;
    } else {
        *present = 0;
        *enrolled = session->enrolled;
    }
}

static void on_message(const char *topic, const char *data, size_t len)
{
    if (strcmp(topic, "schedule") == 0) {
        on_schedule(data, len);
    } else if (len == 0) {
        return;
    } else if (strcmp(topic, "config/desired") == 0) {
        on_config(data, len);
    } else if (strcmp(topic, "cmd") == 0) {
        on_command(data, len);
    } else if (strcmp(topic, "time/res") == 0) {
        on_time(data, len);
    } else if (strcmp(topic, "live") == 0) {
        on_live(data, len);
    } else if (strcmp(topic, "ota") == 0) {
        ESP_LOGW(TAG, "OTA is not implemented yet");
    }
}

static void on_connected(void)
{
    request_time();
    status_requested = true;
}

static void on_disconnected(void)
{
}

// ---------------------------------------------------------------- loop

/** What the screen shows; it is rebuilt only when this changes (round-ui-spec §9.5). */
typedef struct {
    state_t state;
    int64_t schedule_version;
    const void *subject; // the open window, the next window, or the next session today
    ui_locale_t locale;
    bool online;
    bool minimal;
    uint32_t setup; // the setup code on the screen (its generation), 0: none
} view_t;

typedef struct {
    const schedule_session_t *session; // open window's session, or the session between windows
    const schedule_window_t *window;   // open window
    const schedule_window_t *next;     // between windows: the next one
    int done;                          // between windows: windows already over
    const schedule_session_t *today;   // Ready: next session today
} scene_t;

static scene_t read_scene(const schedule_t *s, time_t now, bool in_window, const schedule_session_t *session,
                          const schedule_window_t *window)
{
    scene_t scene = {0};
    if (in_window) {
        scene.session = session;
        scene.window = window;
        return scene;
    }
    if (schedule_between_windows(s, now, &scene.session, &scene.next, &scene.done)) {
        return scene;
    }
    const schedule_session_t *next = schedule_next_session(s, now);
    if (next) {
        struct tm today, then;
        localtime_r(&now, &today);
        localtime_r(&next->starts_at, &then);
        if (today.tm_yday == then.tm_yday && today.tm_year == then.tm_year) {
            scene.today = next;
        }
    }
    return scene;
}

static const void *scene_subject(const scene_t *scene)
{
    return scene->window ? (const void *)scene->window
           : scene->next ? (const void *)scene->next
                         : (const void *)scene->today;
}

static void show(const view_t *v, const schedule_t *s, const scene_t *scene)
{
    const char *room = s->room_name[0] ? s->room_name : NULL;
    bool offline = v->state == STATE_OFFLINE_OPERATION;
    ui_set_minimal(v->minimal);
    char setup[BLE_SETUP_PAYLOAD_MAX];
    if (v->setup && ble_setup_payload(setup)) {
        ui_show_setup(setup);
        return;
    }
    switch (v->state) {
    case STATE_CONNECTING:
        ui_show_status(UI_STEP_CONNECTING, NULL);
        return;
    case STATE_CONFIG_SYNC:
        ui_show_status(UI_STEP_SYNC, NULL);
        return;
    case STATE_SAFE_HOLD:
        ui_show_safe_hold(room, identity_serial());
        return;
    case STATE_BROADCASTING:
    case STATE_OFFLINE_OPERATION:
    case STATE_READY:
        break;
    }

    if (scene->window) {
        // 09 / 10 / 12a
        char qr[TOKEN_QR_PAYLOAD_MAX];
        bool with_qr = scene->session->qr_enabled &&
                       token_qr_payload(scene->session->secret, scene->session->session_id_bytes,
                                        scene->window->index, qr) == ESP_OK;
        int present, enrolled;
        window_count(scene->session, scene->window, &present, &enrolled);
        ui_window_t w = {
            .present = present,
            .enrolled = enrolled,
            .course_code = scene->session->course_code,
            .course_title = scene->session->course_title,
            .instructor = scene->session->instructor,
            .room = room,
            .position = schedule_window_position(scene->session, scene->window),
            .count = scene->session->window_count,
            .starts_at = scene->window->starts_at,
            .ends_at = scene->window->ends_at,
            .offline = offline,
            .qr_payload = with_qr ? qr : NULL,
        };
        ui_show_window(&w);
    } else if (scene->next) {
        // 11
        ui_between_t b = {
            .course_code = scene->session->course_code,
            .room = room,
            .done = scene->done,
            .count = scene->session->window_count,
            .next_starts_at = scene->next->starts_at,
        };
        ui_show_between(&b);
    } else {
        // 07 / 08 / 12b
        const schedule_session_t *today = scene->today;
        ui_show_ready(room, today ? today->course_code : NULL, today ? today->starts_at : 0,
                      today ? today->ends_at : 0, offline);
    }
}

void master_run(const identity_t *identity)
{
    lock = xSemaphoreCreateMutex();
    running = true;
    const link_handlers_t handlers = {
        .on_connected = on_connected,
        .on_disconnected = on_disconnected,
        .on_message = on_message,
    };
    ESP_ERROR_CHECK(link_start(identity, &handlers));

    // view_t is compared with memcmp, so padding must be zeroed as well.
    view_t shown;
    memset(&shown, 0xff, sizeof(shown));
    // Compared by session ID, not pointer: a new schedule may reuse the memory.
    char broadcast_session[37] = "";
    int broadcast_window = -1;
    int applied_tx = -100, applied_interval = -1;
    TickType_t last_status = 0;

    for (;;) {
        if (decommissioned) {
            beacon_stop();
            identity_erase();
            ESP_LOGW(TAG, "Credentials erased, restarting into Provisioning");
            vTaskDelay(pdMS_TO_TICKS(1000));
            esp_restart();
        }
        if (reboot_requested) {
            beacon_stop();
            ui_show_status(UI_STEP_RESTARTING, NULL);
            ESP_LOGI(TAG, "Restarting (REBOOT command)");
            // Time for the PUBACK and the ack to leave.
            vTaskDelay(pdMS_TO_TICKS(1500));
            esp_restart();
        }
        time_t now = time(NULL);
        bool online = link_is_connected();
        bool time_ok = timesync_is_reliable();

        xSemaphoreTake(lock, portMAX_DELAY);
        if (tx_power_dbm != applied_tx || adv_interval_ms != applied_interval) {
            applied_tx = tx_power_dbm;
            applied_interval = adv_interval_ms;
            beacon_set_tx_power(applied_tx);
            beacon_set_interval(applied_interval);
            broadcast_window = -1; // restart advertising with the new parameters
        }
        ui_set_locale(locale);

        bool has_schedule = schedule.version > 0;
        bool schedule_ok = schedule_is_valid(&schedule, now);
        const schedule_session_t *session = NULL;
        const schedule_window_t *window = NULL;
        bool in_window = schedule_ok && schedule_active_window(&schedule, now, &session, &window);

        state_t next;
        if (!time_ok || (!online && has_schedule && !schedule_ok)) {
            next = STATE_SAFE_HOLD;
        } else if (!has_schedule) {
            next = online ? STATE_CONFIG_SYNC : STATE_CONNECTING;
        } else if (!online) {
            next = STATE_OFFLINE_OPERATION;
        } else {
            next = in_window ? STATE_BROADCASTING : STATE_READY;
        }

        // Broadcast rule (§3.1): the token of the current window, nothing outside windows.
        bool may_broadcast = next == STATE_BROADCASTING || next == STATE_OFFLINE_OPERATION;
        if (may_broadcast && in_window) {
            if (strcmp(broadcast_session, session->session_id) != 0 || broadcast_window != window->index) {
                uint8_t token[TOKEN_BLE_BYTES];
                token_ble(session->secret, window->index, token);
                beacon_broadcast(token);
                strlcpy(broadcast_session, session->session_id, sizeof(broadcast_session));
                broadcast_window = window->index;
                ESP_LOGI(TAG, "Broadcasting %s window %u", session->course_code, window->index);
            }
        } else if (broadcast_window != -1) {
            beacon_stop();
            broadcast_session[0] = '\0';
            broadcast_window = -1;
            ESP_LOGI(TAG, "Broadcast stopped");
        }

        window_open = may_broadcast && in_window;
        if (redraw_requested) {
            redraw_requested = false;
            memset(&shown, 0xff, sizeof(shown));
        }

        scene_t scene = read_scene(&schedule, now, in_window, session, window);
        view_t view;
        memset(&view, 0, sizeof(view));
        view.state = next;
        view.schedule_version = schedule.version;
        view.subject = scene_subject(&scene);
        view.locale = locale;
        view.online = online;
        view.minimal = minimal_display;
        // Nothing to show or broadcast and no Wi-Fi: offer to set another network.
        bool idle = next == STATE_CONNECTING || next == STATE_CONFIG_SYNC || next == STATE_SAFE_HOLD;
        view.setup = idle && net_offline_ms() > SETUP_AFTER_MS ? ble_setup_generation() : 0;
        if (memcmp(&view, &shown, sizeof(view)) != 0) {
            show(&view, &schedule, &scene);
            shown = view;
        } else if (scene.window) {
            // Only the counter changed: update it in place, without a screen transition.
            int present, enrolled;
            window_count(scene.session, scene.window, &present, &enrolled);
            ui_set_count(present, enrolled);
        }
        xSemaphoreGive(lock);

        if (identify_requested) {
            identify_requested = false;
            ui_identify(identity_serial(), 30);
        }
        if (identify_stop_requested) {
            identify_stop_requested = false;
            ui_identify_stop();
        }

        if (next != state) {
            ESP_LOGI(TAG, "State %s -> %s", STATE_NAMES[state], STATE_NAMES[next]);
            state = next;
            status_requested = true;
        }
        TickType_t tick = xTaskGetTickCount();
        if (online && (status_requested || tick - last_status >= pdMS_TO_TICKS(STATUS_PERIOD_SECS * 1000))) {
            status_requested = false;
            last_status = tick;
            publish_status();
        }
        vTaskDelay(pdMS_TO_TICKS(1000));
    }
}

const char *master_state(void)
{
    return running ? STATE_NAMES[state] : NULL;
}

bool master_window_open(void)
{
    return window_open;
}

void master_report_event(const char *event)
{
    if (!link_is_connected()) {
        return;
    }
    cJSON *json = cJSON_CreateObject();
    cJSON_AddStringToObject(json, "type", event);
    cJSON_AddNumberToObject(json, "ts", (double)now_ms());
    publish_json("events", json, 1);
}

void master_request_redraw(void)
{
    redraw_requested = true;
}
