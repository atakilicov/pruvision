#include "ui.h"

#include <ctype.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "esp_heap_caps.h"
#include "esp_lvgl_port.h"
#include "led.h"
#include "libs/qrcode/qrcodegen.h"
#include "lvgl.h"

// Layout, colours and copy follow firmware/design/round-ui-spec.md (§3–§8).

LV_FONT_DECLARE(pv_m14);
LV_FONT_DECLARE(pv_m15);
LV_FONT_DECLARE(pv_sb15);
LV_FONT_DECLARE(pv_sb18);
LV_FONT_DECLARE(pv_num56);
LV_FONT_DECLARE(pv_code44);
LV_FONT_DECLARE(pv_course32);
LV_FONT_DECLARE(pv_course26);
LV_FONT_DECLARE(pv_icon20);
LV_FONT_DECLARE(pv_icon40);
LV_FONT_DECLARE(pv_icon64);
// PRUVISION mark and wordmark, alpha only (pv_brand.c, generated from brand/).
LV_IMAGE_DECLARE(pv_mark_64);
LV_IMAGE_DECLARE(pv_wordmark_16);

// §3 colour tokens
#define C_BG     0x000000
#define C_TEXT   0xFFFFFF
#define C_MUTED  0x8E8E93
#define C_FAINT  0x3A3A3C
#define C_BUSY   0x2C2C2E
#define C_TRACK  0x1C1C1E
#define C_BLUE   0x0A84FF
#define C_GREEN  0x30D158
#define C_ORANGE 0xFF9F0A
#define C_RED    0xFF453A
#define C_INDIGO 0x5E5CE6

// §5 Phosphor code points
#define I_BROADCAST      0xE0F2
#define I_WIFI           0xE4EA
#define I_WIFI_SLASH     0xE4F2
#define I_CLOCK          0xE19E
#define I_CLOUD          0xE1AA
#define I_CLOUD_SLASH    0xE1B6
#define I_CALENDAR_DOTS  0xE7B4
#define I_CALENDAR_CHECK 0xE712
#define I_LINK_BREAK     0xE2E4
#define I_OCTAGON        0xE4E4
#define I_X_CIRCLE       0xE4F8
#define I_RESTART        0xE036
#define I_CHECK_CIRCLE   0xE184
#define I_DOWNLOAD       0xE20C
#define I_HAND           0xE580
#define I_POWER          0xE3DA
#define I_RESET          0xE038
#define I_PROHIBIT       0xE3DE

// §6.1 global grid
#define CX          120
#define RING_W      12
#define HERO_Y      96
#define HERO_D      72
#define ARC_RANGE   1000
#define MAX_DOTS    12    // window dots on the ring; more become "i/n"
#define DOT_RADIUS  98    // centre of the dots, just inside the ring (inner edge 108)
#define DOT_STEP    13.0f // degrees between dots (the curve of the ring stays visible)
#define PAIRING_TTL (15 * 60)

// Motion (round-ui-spec §8)
#define SCREEN_FADE_MS 280
#define RING_SWEEP_MS  600
#define SPIN_TURN_MS   2000   // one clockwise turn of the busy arc
#define SPIN_TAIL_DEG  120
#define STEP_PULSE_MS  600    // half a blink of the boot step icon
#define BOOT_STEP_Y    196    // centre of the boot step icon

typedef struct {
    int16_t y;
    int16_t max_w;
    const lv_font_t *font;
} slot_t;

// §6.2 slots (centre y, max width, font)
static const slot_t A_CROWN = {44, 100, &pv_sb15};
static const slot_t A_TITLE = {146, 186, &pv_sb18};
static const slot_t A_SUB = {169, 160, &pv_m15};
static const slot_t A_CAPTION = {191, 116, &pv_m14};
static const slot_t B_LABEL = {72, 156, &pv_sb15};
static const slot_t B_NUMBER = {112, 176, &pv_num56};
static const slot_t B_TITLE = {158, 170, &pv_sb18};
static const slot_t B_CAPTION = {182, 136, &pv_m15};
static const slot_t C_LABEL = {60, 140, &pv_sb15};
static const slot_t C_CODE1 = {102, 176, &pv_code44};
static const slot_t C_CODE2 = {150, 160, &pv_code44};
static const slot_t C_CAPTION = {194, 110, &pv_m14};
static const slot_t D_CROWN = {38, 76, &pv_sb15};
static const slot_t D_CAPTION = {199, 92, &pv_sb15};
#define B_CROWN_Y 46
// Window screen (09): small symbol and counter on top, the course code in the centre,
// then the course title (fitted to its length) and the instructor.
#define W_ICON_Y      44
#define W_TITLE_TOP   142
#define W_TITLE_W     180  // one line
#define W_TITLE_W2    166  // two lines
#define SAFE_RADIUS   99   // every text box corner stays inside this radius (§7.3)
static const slot_t W_COUNT = {76, 120, &pv_sb18};
static const slot_t W_CODE = {120, 182, &pv_course32};
static const slot_t W_CODE_SMALL = {120, 182, &pv_course26};

// §7.1 strings
typedef enum {
    T_WIFI,
    T_NO_WIFI,
    T_RETRYING,
    T_SETUP_USB,
    T_SETUP_SCAN,
    T_TIME,
    T_PAIR,
    T_SERVER_DOWN,
    T_REGISTERED,
    T_REGISTERED_HINT,
    T_CONNECTING,
    T_SCHEDULE,
    T_READY_NONE,
    T_READY_NEXT,
    T_UNTIL,
    T_NEXT_CHECK,
    T_SAFE_TITLE,
    T_SAFE_HINT,
    T_SELFTEST,
    T_ERROR,
    T_UPDATING,
    T_KEEP_PLUGGED,
    T_RESTARTING,
    T_POWER_OFF,
    T_HOLD_RESET,
    T_FACTORY_RESET,
    T_FACTORY_HINT,
    T_LOCKED,
    T_LATER,
    T_COUNT,
} text_id_t;

static const char *const TEXTS[2][T_COUNT] = {
    [UI_LOCALE_EN] = {
        [T_WIFI] = "Connecting to Wi-Fi",
        [T_NO_WIFI] = "No Wi-Fi",
        [T_RETRYING] = "Retrying…",
        [T_SETUP_USB] = "Set up in the panel",
        [T_SETUP_SCAN] = "Scan in app",
        [T_TIME] = "Syncing time",
        [T_PAIR] = "Pairing code",
        [T_SERVER_DOWN] = "Server unreachable",
        [T_REGISTERED] = "Already registered",
        [T_REGISTERED_HINT] = "Remove it in the panel",
        [T_CONNECTING] = "Connecting to server",
        [T_SCHEDULE] = "Loading schedule",
        [T_READY_NONE] = "No classes left today",
        [T_READY_NEXT] = "Next class",
        [T_UNTIL] = "until",
        [T_NEXT_CHECK] = "Next check",
        [T_SAFE_TITLE] = "Attendance on hold",
        [T_SAFE_HINT] = "Tell the instructor",
        [T_SELFTEST] = "Self-test failed",
        [T_ERROR] = "Error",
        [T_UPDATING] = "Updating",
        [T_KEEP_PLUGGED] = "Keep it plugged in",
        [T_RESTARTING] = "Restarting",
        [T_POWER_OFF] = "Turning off",
        [T_HOLD_RESET] = "Hold 10 s to reset",
        [T_FACTORY_RESET] = "Resetting",
        [T_FACTORY_HINT] = "Factory settings",
        [T_LOCKED] = "Locked during class",
        [T_LATER] = "Try again later",
    },
    [UI_LOCALE_TR] = {
        [T_WIFI] = "Wi-Fi'ye bağlanıyor",
        [T_NO_WIFI] = "Wi-Fi yok",
        [T_RETRYING] = "Yeniden deneniyor…",
        [T_SETUP_USB] = "Panelden ayarlayın",
        [T_SETUP_SCAN] = "Okut ve kur",
        [T_TIME] = "Saat eşitleniyor",
        [T_PAIR] = "Eşleştirme kodu",
        [T_SERVER_DOWN] = "Sunucu erişilemez",
        [T_REGISTERED] = "Cihaz zaten kayıtlı",
        [T_REGISTERED_HINT] = "Panelden kaldırın",
        [T_CONNECTING] = "Sunucuya bağlanıyor",
        [T_SCHEDULE] = "Program alınıyor",
        [T_READY_NONE] = "Bugün ders kalmadı",
        [T_READY_NEXT] = "Sıradaki ders",
        [T_UNTIL] = "bitiş",
        [T_NEXT_CHECK] = "Sonraki yoklama",
        [T_SAFE_TITLE] = "Yoklama alınamıyor",
        [T_SAFE_HINT] = "Eğitmene bildirin",
        [T_SELFTEST] = "Öz test başarısız",
        [T_ERROR] = "Hata",
        [T_UPDATING] = "Güncelleniyor",
        [T_KEEP_PLUGGED] = "Fişi çekmeyin",
        [T_RESTARTING] = "Yeniden başlatılıyor",
        [T_POWER_OFF] = "Kapanıyor",
        [T_HOLD_RESET] = "Sıfırlamak için 10 sn",
        [T_FACTORY_RESET] = "Sıfırlanıyor",
        [T_FACTORY_HINT] = "Fabrika ayarları",
        [T_LOCKED] = "Ders sürerken kilitli",
        [T_LATER] = "Sonra tekrar deneyin",
    },
};

// Error code shown when the token self-test fails (listed in the SDD).
#define ERROR_SELF_TEST "E21"

static ui_locale_t locale;
static bool minimal;

// Per-screen live parts; begin_screen() resets them.
static lv_timer_t *tick_timer;
static lv_obj_t *ring_arc;
static time_t ring_start, ring_end;
static lv_obj_t *clock_label;
static lv_obj_t *count_label;
static int clock_minute = -1;
static lv_obj_t *boot_step;        // step icon under the logo, while the boot screen shows
static uint32_t boot_step_icon;

static char boot_version[16];

// Identify overlay (lives on the top layer across screen changes).
static lv_obj_t *identify_layer;
static lv_timer_t *identify_timer;
static int identify_ticks;
static uint32_t led_rgb;
static led_mode_t led_mode;

static const char *t(text_id_t id)
{
    return TEXTS[locale][id];
}

static void set_led(uint32_t rgb, led_mode_t mode)
{
    led_rgb = rgb;
    led_mode = mode;
    if (!identify_layer) {
        led_show(rgb, mode);
    }
}

static void format_clock(time_t when, char *out, size_t size)
{
    struct tm local;
    localtime_r(&when, &local);
    strftime(out, size, "%H:%M", &local);
}

/** UTF-8 for one code point of the Private Use Area (3 bytes). */
static const char *glyph(uint32_t cp)
{
    static char buf[8][4];
    static int next;
    char *out = buf[next++ % 8];
    out[0] = (char)(0xE0 | (cp >> 12));
    out[1] = (char)(0x80 | ((cp >> 6) & 0x3F));
    out[2] = (char)(0x80 | (cp & 0x3F));
    out[3] = '\0';
    return out;
}

// ---------------------------------------------------------------- building blocks

static void on_tick(lv_timer_t *timer);

/** A new, empty screen for the next state; the caller holds the LVGL lock and calls end_screen(). */
static lv_obj_t *begin_screen(void)
{
    if (tick_timer) {
        lv_timer_delete(tick_timer);
        tick_timer = NULL;
    }
    ring_arc = NULL;
    boot_step = NULL;
    clock_label = NULL;
    count_label = NULL;
    clock_minute = -1;
    lv_obj_t *screen = lv_obj_create(NULL);
    lv_obj_set_style_bg_color(screen, lv_color_hex(C_BG), 0);
    lv_obj_set_style_bg_opa(screen, LV_OPA_COVER, 0);
    lv_obj_remove_flag(screen, LV_OBJ_FLAG_SCROLLABLE);
    tick_timer = lv_timer_create(on_tick, 1000, NULL);
    return screen;
}

/** Fades the new screen in over the old one, which is deleted afterwards (with its animations). */
static void end_screen(lv_obj_t *screen)
{
    lv_screen_load_anim(screen, LV_SCREEN_LOAD_ANIM_FADE_IN, SCREEN_FADE_MS, 0, true);
}

// An alpha-only image centred on x at height cy, drawn in `color`.
static lv_obj_t *brand_image(lv_obj_t *parent, const lv_image_dsc_t *src, int32_t cy, uint32_t color)
{
    lv_obj_t *img = lv_image_create(parent);
    lv_image_set_src(img, src);
    lv_obj_set_style_image_recolor(img, lv_color_hex(color), 0);
    lv_obj_set_style_image_recolor_opa(img, LV_OPA_COVER, 0);
    lv_obj_set_pos(img, CX - (int32_t)src->header.w / 2, cy - (int32_t)src->header.h / 2);
    return img;
}

/** §7.3: fixed box, one line, cut with "…", centred on (120, slot.y). */
static lv_obj_t *label_in(lv_obj_t *parent, const slot_t *slot, const char *text, uint32_t color)
{
    lv_obj_t *label = lv_label_create(parent);
    lv_label_set_long_mode(label, LV_LABEL_LONG_MODE_DOTS);
    lv_label_set_text(label, text ? text : "");
    lv_obj_set_style_text_font(label, slot->font, 0);
    lv_obj_set_style_text_color(label, lv_color_hex(color), 0);
    lv_obj_set_style_text_align(label, LV_TEXT_ALIGN_CENTER, 0);
    int32_t h = lv_font_get_line_height(slot->font);
    lv_obj_set_size(label, slot->max_w, h);
    lv_obj_set_pos(label, CX - slot->max_w / 2, slot->y - h / 2);
    return label;
}

typedef enum {
    RING_FULL,      // steady state
    RING_COUNTDOWN, // drains from ring_start to ring_end
    RING_PROGRESS,  // value set by the caller
    RING_TRACK,     // only the dim track (between windows)
} ring_kind_t;

static int remaining_permille(time_t start, time_t end)
{
    time_t now = time(NULL);
    if (end <= start || now >= end) {
        return 0;
    }
    if (now <= start) {
        return ARC_RANGE;
    }
    return (int)((end - now) * ARC_RANGE / (end - start));
}

static void ring_sweep_exec(void *arc, int32_t v)
{
    lv_arc_set_value(arc, v);
}

static lv_obj_t *add_ring(lv_obj_t *parent, uint32_t color, ring_kind_t kind, int value)
{
    lv_obj_t *arc = lv_arc_create(parent);
    lv_obj_set_size(arc, 240, 240);
    lv_obj_set_pos(arc, 0, 0);
    lv_arc_set_rotation(arc, 270);
    lv_arc_set_bg_angles(arc, 0, 360);
    lv_arc_set_range(arc, 0, ARC_RANGE);
    lv_arc_set_value(arc, kind == RING_TRACK ? 0 : kind == RING_FULL ? ARC_RANGE : value);
    lv_obj_remove_style(arc, NULL, LV_PART_KNOB);
    lv_obj_remove_flag(arc, LV_OBJ_FLAG_CLICKABLE);
    lv_obj_set_style_pad_all(arc, 0, LV_PART_MAIN);
    lv_obj_set_style_arc_width(arc, RING_W, LV_PART_MAIN);
    lv_obj_set_style_arc_width(arc, RING_W, LV_PART_INDICATOR);
    lv_obj_set_style_arc_color(arc, lv_color_hex(color), LV_PART_MAIN);
    lv_obj_set_style_arc_opa(arc, 64, LV_PART_MAIN); // §3: the track is the colour at 25 %
    lv_obj_set_style_arc_color(arc, lv_color_hex(color), LV_PART_INDICATOR);
    lv_obj_set_style_arc_rounded(arc, kind == RING_COUNTDOWN, LV_PART_INDICATOR);
    lv_obj_set_style_arc_rounded(arc, false, LV_PART_MAIN);
    if (kind == RING_FULL) {
        // A steady ring fills in once when its screen appears.
        lv_anim_t a;
        lv_anim_init(&a);
        lv_anim_set_var(&a, arc);
        lv_anim_set_exec_cb(&a, ring_sweep_exec);
        lv_anim_set_values(&a, 0, ARC_RANGE);
        lv_anim_set_duration(&a, RING_SWEEP_MS);
        lv_anim_set_path_cb(&a, lv_anim_path_ease_out);
        lv_anim_start(&a);
    }
    return arc;
}

static void countdown_ring(lv_obj_t *parent, uint32_t color, time_t start, time_t end)
{
    ring_start = start;
    ring_end = end;
    ring_arc = add_ring(parent, color, RING_COUNTDOWN, remaining_permille(start, end));
}

/** Busy ring: one rounded arc turning clockwise at a steady speed on a neutral track. */
static void spinner_exec(void *arc, int32_t deg)
{
    // Arc angles count clockwise from the top (rotation 270); only the moved ends are redrawn.
    lv_arc_set_angles(arc, (deg + 360 - SPIN_TAIL_DEG) % 360, deg);
}

static void add_spinner(lv_obj_t *parent, uint32_t color)
{
    lv_obj_t *arc = lv_arc_create(parent);
    lv_obj_set_size(arc, 240, 240);
    lv_obj_set_pos(arc, 0, 0);
    lv_arc_set_rotation(arc, 270);
    lv_arc_set_bg_angles(arc, 0, 360);
    lv_obj_remove_style(arc, NULL, LV_PART_KNOB);
    lv_obj_remove_flag(arc, LV_OBJ_FLAG_CLICKABLE);
    lv_obj_set_style_pad_all(arc, 0, LV_PART_MAIN);
    lv_obj_set_style_arc_width(arc, RING_W, LV_PART_MAIN);
    lv_obj_set_style_arc_width(arc, RING_W, LV_PART_INDICATOR);
    lv_obj_set_style_arc_color(arc, lv_color_hex(C_TRACK), LV_PART_MAIN);
    lv_obj_set_style_arc_color(arc, lv_color_hex(color), LV_PART_INDICATOR);
    lv_obj_set_style_arc_rounded(arc, true, LV_PART_INDICATOR);

    lv_anim_t a;
    lv_anim_init(&a);
    lv_anim_set_var(&a, arc);
    lv_anim_set_exec_cb(&a, spinner_exec);
    lv_anim_set_values(&a, 0, 359);
    lv_anim_set_duration(&a, SPIN_TURN_MS);
    lv_anim_set_repeat_count(&a, LV_ANIM_REPEAT_INFINITE);
    lv_anim_set_path_cb(&a, lv_anim_path_linear);
    lv_anim_start(&a);
    spinner_exec(arc, 0);
}

static lv_obj_t *circle(lv_obj_t *parent, int cx, int cy, int d, uint32_t color)
{
    lv_obj_t *obj = lv_obj_create(parent);
    lv_obj_remove_style_all(obj);
    lv_obj_set_size(obj, d, d);
    lv_obj_set_pos(obj, cx - d / 2, cy - d / 2);
    lv_obj_set_style_radius(obj, LV_RADIUS_CIRCLE, 0);
    lv_obj_set_style_bg_color(obj, lv_color_hex(color), 0);
    lv_obj_set_style_bg_opa(obj, LV_OPA_COVER, 0);
    lv_obj_remove_flag(obj, LV_OBJ_FLAG_SCROLLABLE | LV_OBJ_FLAG_CLICKABLE);
    return obj;
}

static void icon_label(lv_obj_t *parent, uint32_t cp, const lv_font_t *font, uint32_t color)
{
    lv_obj_t *label = lv_label_create(parent);
    lv_label_set_text(label, glyph(cp));
    lv_obj_set_style_text_font(label, font, 0);
    lv_obj_set_style_text_color(label, lv_color_hex(color), 0);
    lv_obj_center(label);
}

/** Hero disc (§6.1): Ø72 at (120, 96) with a white 40 px glyph. */
static lv_obj_t *hero(lv_obj_t *parent, uint32_t cp, uint32_t color)
{
    lv_obj_t *disc = circle(parent, CX, HERO_Y, HERO_D, color);
    icon_label(disc, cp, &pv_icon40, C_TEXT);
    return disc;
}

static void breathe_exec(void *obj, int32_t v)
{
    lv_obj_set_style_bg_opa(obj, (lv_opa_t)v, 0);
}

/** §8: Safe Hold breathing, opacity 255 ↔ 140 over 2 s. */
static void add_breathing(lv_obj_t *disc)
{
    if (minimal) {
        return;
    }
    lv_anim_t a;
    lv_anim_init(&a);
    lv_anim_set_var(&a, disc);
    lv_anim_set_exec_cb(&a, breathe_exec);
    lv_anim_set_values(&a, 255, 140);
    lv_anim_set_duration(&a, 2000);
    lv_anim_set_reverse_duration(&a, 2000);
    lv_anim_set_repeat_count(&a, LV_ANIM_REPEAT_INFINITE);
    lv_anim_set_path_cb(&a, lv_anim_path_ease_in_out);
    lv_anim_start(&a);
}

/** Offline badge (§6.1): orange Ø32 at (146, 70) with a black cut-out and cloud-slash. */
static void add_offline_badge(lv_obj_t *parent)
{
    circle(parent, 146, 70, 38, C_BG);
    lv_obj_t *badge = circle(parent, 146, 70, 32, C_ORANGE);
    icon_label(badge, I_CLOUD_SLASH, &pv_icon20, C_BG);
}

/**
 * Window dots along the bottom of the ring, left to right (window 1 on the left):
 * `done` are grey, the current one is larger in `color` (outlined between windows),
 * later ones are faint. More than MAX_DOTS windows become the text "i/n".
 */
static void add_arc_dots(lv_obj_t *parent, int current, int done, int count, uint32_t color, bool outlined)
{
    if (count <= 0) {
        return;
    }
    if (count > MAX_DOTS) {
        char text[24];
        snprintf(text, sizeof(text), "%d/%d", current, count);
        slot_t slot = {204, 80, &pv_m14};
        label_in(parent, &slot, text, C_MUTED);
        return;
    }
    for (int i = 1; i <= count; i++) {
        float deg = 90.0f + ((count + 1) / 2.0f - i) * DOT_STEP;
        float rad = deg * (float)M_PI / 180.0f;
        int x = CX + (int)lroundf(DOT_RADIUS * cosf(rad));
        int y = CX + (int)lroundf(DOT_RADIUS * sinf(rad));
        if (i == current) {
            lv_obj_t *dot = circle(parent, x, y, 12, color);
            if (outlined) {
                lv_obj_set_style_bg_opa(dot, LV_OPA_TRANSP, 0);
                lv_obj_set_style_border_width(dot, 2, 0);
                lv_obj_set_style_border_color(dot, lv_color_hex(color), 0);
            }
        } else {
            circle(parent, x, y, 8, i <= done ? C_MUTED : C_FAINT);
        }
    }
}

/** Template B crown row: 20 px icon + 6 px gap + crown text, centred at y 46. */
static void add_crown_row(lv_obj_t *parent, uint32_t cp, uint32_t icon_color, const char *text)
{
    lv_obj_t *row = lv_obj_create(parent);
    lv_obj_remove_style_all(row);
    lv_obj_set_flex_flow(row, LV_FLEX_FLOW_ROW);
    lv_obj_set_flex_align(row, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER);
    lv_obj_set_style_pad_column(row, 6, 0);
    lv_obj_set_size(row, LV_SIZE_CONTENT, 22);
    lv_obj_align(row, LV_ALIGN_TOP_MID, 0, B_CROWN_Y - 11);

    lv_obj_t *icon = lv_label_create(row);
    lv_label_set_text(icon, glyph(cp));
    lv_obj_set_style_text_font(icon, &pv_icon20, 0);
    lv_obj_set_style_text_color(icon, lv_color_hex(icon_color), 0);
    if (text && text[0]) {
        lv_obj_t *label = lv_label_create(row);
        lv_label_set_long_mode(label, LV_LABEL_LONG_MODE_DOTS);
        lv_label_set_text(label, text);
        lv_obj_set_style_text_font(label, &pv_sb15, 0);
        lv_obj_set_style_text_color(label, lv_color_hex(C_TEXT), 0);
        lv_obj_set_style_max_width(label, 104 - 26, 0);
    }
}

static void on_tick(lv_timer_t *timer)
{
    if (ring_arc) {
        lv_arc_set_value(ring_arc, remaining_permille(ring_start, ring_end));
    }
    if (clock_label) {
        time_t now = time(NULL);
        struct tm local;
        localtime_r(&now, &local);
        if (local.tm_min != clock_minute) {
            clock_minute = local.tm_min;
            char text[8];
            strftime(text, sizeof(text), "%H:%M", &local);
            lv_label_set_text(clock_label, text);
        }
    }
}

// ---------------------------------------------------------------- screens

esp_err_t ui_init(ui_locale_t initial)
{
    locale = initial;
    return ESP_OK;
}

void ui_set_locale(ui_locale_t value)
{
    locale = value;
}

void ui_set_minimal(bool value)
{
    minimal = value;
}

static void opa_exec(void *obj, int32_t v)
{
    lv_obj_set_style_opa(obj, (lv_opa_t)v, 0);
}

/** 01: the logo, with an empty step icon under it. Caller holds the LVGL lock. */
static void show_boot_screen(void)
{
    lv_obj_t *screen = begin_screen();
    add_spinner(screen, C_TEXT);
    brand_image(screen, &pv_mark_64, 90, C_TEXT);
    brand_image(screen, &pv_wordmark_16, 142, C_TEXT);
    slot_t ver = {166, 116, &pv_m14};
    label_in(screen, &ver, boot_version, C_MUTED);
    boot_step = lv_label_create(screen);
    lv_label_set_text(boot_step, "");
    lv_obj_set_style_text_font(boot_step, &pv_icon20, 0);
    lv_obj_set_style_text_color(boot_step, lv_color_hex(C_TEXT), 0);
    lv_obj_align(boot_step, LV_ALIGN_TOP_MID, 0, BOOT_STEP_Y - 10);
    boot_step_icon = 0;
    end_screen(screen);
}

/**
 * Wi-Fi, time, server and schedule (02a, 03, 06a, 06b) do not get screens of their own: their
 * icon blinks softly under the logo. After a problem screen the logo comes back.
 */
static void show_boot_step(uint32_t icon)
{
    if (!boot_step) {
        show_boot_screen();
    }
    if (icon == boot_step_icon) {
        return; // same step: keep the blink going
    }
    boot_step_icon = icon;
    lv_label_set_text(boot_step, glyph(icon));
    lv_anim_delete(boot_step, opa_exec);
    if (minimal) {
        lv_obj_set_style_opa(boot_step, LV_OPA_COVER, 0);
        return;
    }
    lv_anim_t a;
    lv_anim_init(&a);
    lv_anim_set_var(&a, boot_step);
    lv_anim_set_exec_cb(&a, opa_exec);
    lv_anim_set_values(&a, LV_OPA_20, LV_OPA_COVER);
    lv_anim_set_duration(&a, STEP_PULSE_MS);
    lv_anim_set_reverse_duration(&a, STEP_PULSE_MS);
    lv_anim_set_repeat_count(&a, LV_ANIM_REPEAT_INFINITE);
    lv_anim_set_path_cb(&a, lv_anim_path_ease_in_out);
    lv_anim_start(&a);
}

void ui_show_boot(const char *version)
{
    snprintf(boot_version, sizeof(boot_version), "%s", version);
    if (!lvgl_port_lock(0)) {
        return;
    }
    show_boot_screen();
    lvgl_port_unlock();
    set_led(C_TEXT, LED_BREATHE);
}

void ui_show_status(ui_step_t step, const char *detail)
{
    typedef struct {
        uint32_t icon;
        uint32_t color;   // disc colour
        uint32_t ring;    // ring / spinner colour
        bool spinning;
        text_id_t title;
        int sub;          // text_id_t, or -1
    } status_t;
    static const status_t STATUS[] = {
        [UI_STEP_WIFI] = {I_WIFI, C_BUSY, C_TEXT, true, T_WIFI, -1},
        [UI_STEP_NO_WIFI] = {I_WIFI_SLASH, C_ORANGE, C_ORANGE, true, T_NO_WIFI, T_RETRYING},
        [UI_STEP_SETUP_WIFI] = {I_WIFI_SLASH, C_ORANGE, C_ORANGE, false, T_NO_WIFI, T_SETUP_USB},
        [UI_STEP_TIME] = {I_CLOCK, C_BUSY, C_TEXT, true, T_TIME, -1},
        [UI_STEP_SERVER_UNREACHABLE] = {I_CLOUD_SLASH, C_ORANGE, C_ORANGE, true, T_SERVER_DOWN, T_RETRYING},
        [UI_STEP_ALREADY_REGISTERED] = {I_LINK_BREAK, C_RED, C_RED, false, T_REGISTERED, T_REGISTERED_HINT},
        [UI_STEP_CONNECTING] = {I_CLOUD, C_BUSY, C_TEXT, true, T_CONNECTING, -1},
        [UI_STEP_SYNC] = {I_CALENDAR_DOTS, C_BUSY, C_TEXT, true, T_SCHEDULE, -1},
        [UI_STEP_SELF_TEST_FAILED] = {I_X_CIRCLE, C_RED, C_RED, false, T_SELFTEST, -1},
        [UI_STEP_RESTARTING] = {I_RESTART, C_BUSY, C_TEXT, true, T_RESTARTING, -1},
        [UI_STEP_POWERING_OFF] = {I_POWER, C_BUSY, C_MUTED, false, T_POWER_OFF, T_HOLD_RESET},
        [UI_STEP_FACTORY_RESET] = {I_RESET, C_RED, C_RED, false, T_FACTORY_RESET, T_FACTORY_HINT},
        [UI_STEP_BUTTON_LOCKED] = {I_PROHIBIT, C_ORANGE, C_ORANGE, false, T_LOCKED, T_LATER},
    };
    const status_t *s = &STATUS[step];

    if (step == UI_STEP_WIFI || step == UI_STEP_TIME || step == UI_STEP_CONNECTING || step == UI_STEP_SYNC) {
        if (lvgl_port_lock(0)) {
            show_boot_step(s->icon);
            lvgl_port_unlock();
        }
        set_led(C_TEXT, LED_BREATHE);
        return;
    }
    if (!lvgl_port_lock(0)) {
        return;
    }
    lv_obj_t *screen = begin_screen();
    if (s->spinning) {
        add_spinner(screen, s->ring);
    } else {
        add_ring(screen, s->ring, RING_FULL, 0);
    }
    hero(screen, s->icon, s->color);
    label_in(screen, &A_TITLE, t(s->title), C_TEXT);
    if (step == UI_STEP_SELF_TEST_FAILED) {
        char code[24];
        snprintf(code, sizeof(code), "%s %s", t(T_ERROR), ERROR_SELF_TEST);
        label_in(screen, &A_SUB, code, C_MUTED);
    } else if (s->sub >= 0) {
        label_in(screen, &A_SUB, t((text_id_t)s->sub), C_MUTED);
    }
    if (detail) {
        label_in(screen, &A_CAPTION, detail, C_MUTED);
    }
    end_screen(screen);
    lvgl_port_unlock();

    if (s->color == C_BUSY) {
        set_led(C_TEXT, LED_BREATHE);
    } else {
        set_led(s->color, LED_SOLID);
    }
}

void ui_show_pairing(const char *serial, const char *code, time_t expires_at)
{
    char first[5] = "", second[5] = "";
    strncpy(first, code, 4);
    if (strlen(code) > 4) {
        strncpy(second, code + 4, 4);
    }

    if (!lvgl_port_lock(0)) {
        return;
    }
    lv_obj_t *screen = begin_screen();
    if (expires_at > 0) {
        countdown_ring(screen, C_INDIGO, expires_at - PAIRING_TTL, expires_at);
    } else {
        add_ring(screen, C_INDIGO, RING_FULL, 0);
    }
    label_in(screen, &C_LABEL, t(T_PAIR), C_INDIGO);
    lv_obj_set_style_text_letter_space(label_in(screen, &C_CODE1, first, C_TEXT), 3, 0);
    lv_obj_set_style_text_letter_space(label_in(screen, &C_CODE2, second, C_TEXT), 3, 0);
    label_in(screen, &C_CAPTION, serial, C_MUTED);
    end_screen(screen);
    lvgl_port_unlock();
    set_led(C_INDIGO, LED_SOLID);
}

void ui_show_ready(const char *room, const char *next_course, time_t next_start, time_t next_end, bool offline)
{
    if (!lvgl_port_lock(0)) {
        return;
    }
    lv_obj_t *screen = begin_screen();
    add_ring(screen, C_GREEN, RING_FULL, 0);
    if (next_course) {
        // 08 / 12b: template B, the start time is the hero.
        char start[8], end[8], until[24];
        format_clock(next_start, start, sizeof(start));
        format_clock(next_end, end, sizeof(end));
        snprintf(until, sizeof(until), "%s %s", t(T_UNTIL), end);
        add_crown_row(screen, offline ? I_CLOUD_SLASH : I_CHECK_CIRCLE, offline ? C_ORANGE : C_GREEN, room);
        label_in(screen, &B_LABEL, t(T_READY_NEXT), C_GREEN);
        label_in(screen, &B_NUMBER, start, C_TEXT);
        label_in(screen, &B_TITLE, next_course, C_TEXT);
        label_in(screen, &B_CAPTION, until, C_MUTED);
    } else {
        // 07: template A with the device clock as a trust signal.
        label_in(screen, &A_CROWN, room, C_TEXT);
        hero(screen, I_CALENDAR_CHECK, C_GREEN);
        if (offline) {
            add_offline_badge(screen);
        }
        label_in(screen, &A_TITLE, t(T_READY_NONE), C_TEXT);
        clock_label = label_in(screen, &A_CAPTION, "", C_MUTED);
        on_tick(NULL);
    }
    end_screen(screen);
    lvgl_port_unlock();
    set_led(offline ? C_ORANGE : C_GREEN, LED_SOLID);
}

static void qr_deleted(lv_event_t *e)
{
    lv_draw_buf_destroy(lv_event_get_user_data(e));
}

/** 02d / 10: a QR (setup, current window) on a white plate (§6.3, version 3-L, 4 px modules). */
static void add_qr(lv_obj_t *parent, const char *payload)
{
    uint8_t qr[qrcodegen_BUFFER_LEN_FOR_VERSION(4)];
    uint8_t temp[qrcodegen_BUFFER_LEN_FOR_VERSION(4)];
    if (!qrcodegen_encodeText(payload, temp, qr, qrcodegen_Ecc_LOW, 3, 4, qrcodegen_Mask_AUTO, false)) {
        return;
    }
    int size = qrcodegen_getSize(qr);
    const int inner = 116;
    int scale = inner / size; // 4 for version 3, 3 for version 4 (fallback)
    int px = size * scale;

    lv_obj_t *plate = lv_obj_create(parent);
    lv_obj_remove_style_all(plate);
    lv_obj_set_size(plate, 132, 132);
    lv_obj_set_pos(plate, CX - 66, 118 - 66);
    lv_obj_set_style_radius(plate, 10, 0);
    lv_obj_set_style_bg_color(plate, lv_color_hex(C_TEXT), 0);
    lv_obj_set_style_bg_opa(plate, LV_OPA_COVER, 0);

    lv_draw_buf_t *qr_buf = lv_draw_buf_create(px, px, LV_COLOR_FORMAT_RGB565, 0);
    if (!qr_buf) {
        return;
    }
    for (int y = 0; y < px; y++) {
        uint16_t *line = (uint16_t *)(qr_buf->data + y * qr_buf->header.stride);
        for (int x = 0; x < px; x++) {
            line[x] = qrcodegen_getModule(qr, x / scale, y / scale) ? 0x0000 : 0xFFFF;
        }
    }
    lv_obj_t *canvas = lv_canvas_create(plate);
    lv_canvas_set_draw_buf(canvas, qr_buf);
    lv_obj_add_event_cb(canvas, qr_deleted, LV_EVENT_DELETE, qr_buf);
    lv_obj_center(canvas);
}

static void format_count(int present, int enrolled, char *out, size_t size)
{
    snprintf(out, size, "%d/%d", present, enrolled);
}

void ui_set_count(int present, int enrolled)
{
    if (!lvgl_port_lock(0)) {
        return;
    }
    if (count_label && enrolled >= 0) {
        char text[16];
        format_count(present, enrolled, text, sizeof(text));
        if (strcmp(lv_label_get_text(count_label), text) != 0) {
            lv_label_set_text(count_label, text);
        }
    }
    lvgl_port_unlock();
}

/** Widest centred box at `y` (centre) of height `h` whose corners stay inside SAFE_RADIUS. */
static int safe_width(int y, int h, int max)
{
    int dy = abs(y - CX) + h / 2;
    if (dy >= SAFE_RADIUS) {
        return 0;
    }
    int w = 2 * (int)sqrtf((float)(SAFE_RADIUS * SAFE_RADIUS - dy * dy));
    return w < max ? w : max;
}

/**
 * Course title under the code, fitted to its length: one line at 15 px, else one line
 * at 14 px, else two lines at 14 px cut with "…". Returns the bottom edge.
 */
static int add_course_title(lv_obj_t *parent, const char *title, int top)
{
    const lv_font_t *fonts[] = {&pv_sb15, &pv_m14};
    lv_point_t size;
    for (size_t i = 0; i < sizeof(fonts) / sizeof(fonts[0]); i++) {
        lv_text_get_size(&size, title, fonts[i], 0, 0, LV_COORD_MAX, LV_TEXT_FLAG_NONE);
        if (size.x <= W_TITLE_W) {
            int h = lv_font_get_line_height(fonts[i]);
            slot_t slot = {(int16_t)(top + h / 2), W_TITLE_W, fonts[i]};
            label_in(parent, &slot, title, C_TEXT);
            return top + h;
        }
    }
    int h = lv_font_get_line_height(&pv_m14);
    lv_obj_t *label = lv_label_create(parent);
    lv_label_set_long_mode(label, LV_LABEL_LONG_MODE_DOTS);
    lv_label_set_text(label, title);
    lv_obj_set_style_text_font(label, &pv_m14, 0);
    lv_obj_set_style_text_color(label, lv_color_hex(C_TEXT), 0);
    lv_obj_set_style_text_align(label, LV_TEXT_ALIGN_CENTER, 0);
    lv_obj_set_size(label, W_TITLE_W2, 2 * h);
    lv_obj_set_pos(label, CX - W_TITLE_W2 / 2, top);
    return top + 2 * h;
}

void ui_show_setup(const char *qr_payload)
{
    if (!lvgl_port_lock(0)) {
        return;
    }
    lv_obj_t *screen = begin_screen();
    add_ring(screen, C_ORANGE, RING_FULL, 0);
    label_in(screen, &D_CROWN, t(T_NO_WIFI), C_ORANGE);
    add_qr(screen, qr_payload);
    label_in(screen, &D_CAPTION, t(T_SETUP_SCAN), C_TEXT);
    end_screen(screen);
    lvgl_port_unlock();
    set_led(C_ORANGE, LED_SOLID);
}

void ui_show_window(const ui_window_t *w)
{
    char code[24];
    // The course fonts hold capitals only.
    size_t n = 0;
    for (const char *c = w->course_code; c && *c && n < sizeof(code) - 1; c++) {
        code[n++] = (char)((unsigned char)*c < 0x80 ? toupper((unsigned char)*c) : *c);
    }
    code[n] = '\0';

    if (!lvgl_port_lock(0)) {
        return;
    }
    lv_obj_t *screen = begin_screen();
    countdown_ring(screen, C_BLUE, w->starts_at, w->ends_at);
    if (w->qr_payload) {
        add_qr(screen, w->qr_payload);
        label_in(screen, &D_CAPTION, code, C_TEXT);
    } else {
        // Small symbol on top: broadcasting, or the cloud when the server is out of reach.
        lv_obj_t *icon = lv_label_create(screen);
        lv_label_set_text(icon, glyph(w->offline ? I_CLOUD_SLASH : I_BROADCAST));
        lv_obj_set_style_text_font(icon, &pv_icon20, 0);
        lv_obj_set_style_text_color(icon, lv_color_hex(w->offline ? C_ORANGE : C_BLUE), 0);
        lv_obj_align(icon, LV_ALIGN_TOP_MID, 0, W_ICON_Y - 10);

        if (w->enrolled >= 0) {
            char count[16];
            format_count(w->present, w->enrolled, count, sizeof(count));
            count_label = label_in(screen, &W_COUNT, count, C_TEXT);
        }

        // The course code in the centre; long codes drop to the smaller size.
        lv_point_t size;
        lv_text_get_size(&size, code, &pv_course32, 0, 0, LV_COORD_MAX, LV_TEXT_FLAG_NONE);
        label_in(screen, size.x > W_CODE.max_w ? &W_CODE_SMALL : &W_CODE, code, C_TEXT);

        int bottom = W_TITLE_TOP;
        if (w->course_title && w->course_title[0]) {
            bottom = add_course_title(screen, w->course_title, W_TITLE_TOP);
        }
        if (w->instructor && w->instructor[0]) {
            int h = lv_font_get_line_height(&pv_m14);
            int y = bottom + 2 + h / 2;
            slot_t slot = {(int16_t)y, (int16_t)safe_width(y, h, 150), &pv_m14};
            if (slot.max_w > 0) {
                label_in(screen, &slot, w->instructor, C_MUTED);
            }
        }
    }
    add_arc_dots(screen, w->position, w->position - 1, w->count, C_BLUE, false);
    end_screen(screen);
    lvgl_port_unlock();
    set_led(w->offline ? C_ORANGE : C_BLUE, LED_PULSE);
}

void ui_show_between(const ui_between_t *b)
{
    char start[8];
    format_clock(b->next_starts_at, start, sizeof(start));

    if (!lvgl_port_lock(0)) {
        return;
    }
    lv_obj_t *screen = begin_screen();
    add_ring(screen, C_BLUE, RING_TRACK, 0);
    label_in(screen, &B_LABEL, t(T_NEXT_CHECK), C_BLUE);
    label_in(screen, &B_NUMBER, start, C_TEXT);
    label_in(screen, &B_TITLE, b->course_code, C_TEXT);
    label_in(screen, &B_CAPTION, b->room, C_MUTED);
    add_arc_dots(screen, b->done + 1, b->done, b->count, C_BLUE, true);
    end_screen(screen);
    lvgl_port_unlock();
    set_led(C_BLUE, LED_SOLID);
}

void ui_show_safe_hold(const char *room, const char *serial)
{
    if (!lvgl_port_lock(0)) {
        return;
    }
    lv_obj_t *screen = begin_screen();
    add_ring(screen, C_RED, RING_FULL, 0);
    label_in(screen, &A_CROWN, room, C_TEXT);
    add_breathing(hero(screen, I_OCTAGON, C_RED));
    label_in(screen, &A_TITLE, t(T_SAFE_TITLE), C_TEXT);
    label_in(screen, &A_SUB, t(T_SAFE_HINT), C_MUTED);
    label_in(screen, &A_CAPTION, serial, C_MUTED);
    end_screen(screen);
    lvgl_port_unlock();
    set_led(C_RED, LED_BREATHE);
}

void ui_show_update(int percent, const char *version)
{
    char value[8];
    snprintf(value, sizeof(value), "%d%%", percent);

    if (!lvgl_port_lock(0)) {
        return;
    }
    lv_obj_t *screen = begin_screen();
    add_ring(screen, C_INDIGO, RING_PROGRESS, percent * ARC_RANGE / 100);
    add_crown_row(screen, I_DOWNLOAD, C_INDIGO, NULL);
    label_in(screen, &B_LABEL, t(T_UPDATING), C_INDIGO);
    label_in(screen, &B_NUMBER, value, C_TEXT);
    label_in(screen, &B_TITLE, version, C_TEXT);
    label_in(screen, &B_CAPTION, t(T_KEEP_PLUGGED), C_MUTED);
    end_screen(screen);
    lvgl_port_unlock();
    set_led(C_INDIGO, LED_SOLID);
}

// ---------------------------------------------------------------- identify (15c)

/** Removes the overlay and gives the LED back to the current state. Call with the LVGL lock held. */
static void identify_end(void)
{
    if (identify_timer) {
        lv_timer_delete(identify_timer);
        identify_timer = NULL;
    }
    if (identify_layer) {
        lv_obj_delete(identify_layer);
        identify_layer = NULL;
    }
    led_show(led_rgb, led_mode);
}

static void on_identify(lv_timer_t *timer)
{
    if (--identify_ticks <= 0) {
        identify_end();
        return;
    }
    // 1 Hz: white face for 500 ms, the normal screen for 500 ms.
    if (identify_ticks % 2) {
        lv_obj_add_flag(identify_layer, LV_OBJ_FLAG_HIDDEN);
    } else {
        lv_obj_remove_flag(identify_layer, LV_OBJ_FLAG_HIDDEN);
    }
}

void ui_identify(const char *serial, int seconds)
{
    if (!lvgl_port_lock(0)) {
        return;
    }
    if (!identify_layer) {
        identify_layer = lv_obj_create(lv_layer_top());
        lv_obj_remove_style_all(identify_layer);
        lv_obj_set_size(identify_layer, 240, 240);
        lv_obj_set_style_bg_color(identify_layer, lv_color_hex(C_TEXT), 0);
        lv_obj_set_style_bg_opa(identify_layer, LV_OPA_COVER, 0);

        lv_obj_t *hand = lv_label_create(identify_layer);
        lv_label_set_text(hand, glyph(I_HAND));
        lv_obj_set_style_text_font(hand, &pv_icon64, 0);
        lv_obj_set_style_text_color(hand, lv_color_hex(C_BG), 0);
        lv_obj_align(hand, LV_ALIGN_TOP_MID, 0, 100 - 32);
        slot_t slot = {166, 186, &pv_sb18};
        label_in(identify_layer, &slot, serial, C_BG);
        identify_timer = lv_timer_create(on_identify, 500, NULL);
    }
    identify_ticks = seconds * 2;
    lvgl_port_unlock();
    led_show(C_TEXT, LED_BLINK);
}

void ui_identify_stop(void)
{
    if (!lvgl_port_lock(0)) {
        return;
    }
    if (identify_layer) {
        identify_end();
    }
    lvgl_port_unlock();
}
