#include "led.h"

#include "board.h"
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "led_strip.h"
#include "sdkconfig.h"

static const char *TAG = "led";

#define FRAME_MS 40
// The bare WS2812 is very bright next to the display; keep it at about 15 %.
#define MAX_LEVEL 40

static led_strip_handle_t strip;
static volatile uint32_t colour;
static volatile led_mode_t mode = LED_OFF;
static volatile uint32_t mode_started;

/** Brightness 0…255 of the mode at time t (ms since the mode started). */
static uint32_t level(led_mode_t m, uint32_t t)
{
    switch (m) {
    case LED_SOLID:
        return 255;
    case LED_PULSE: {
        // Full at the start of each ripple, fading to a glow over 1.6 s, then glow until the next one.
        uint32_t p = t % 2400;
        return p < 1600 ? 255 - p * 195 / 1600 : 60;
    }
    case LED_BREATHE: {
        uint32_t p = t % 4000;
        uint32_t tri = p < 2000 ? p : 4000 - p;
        return 30 + tri * 225 / 2000;
    }
    case LED_BLINK:
        return (t / 500) % 2 ? 0 : 255;
    case LED_OFF:
    default:
        return 0;
    }
}

static void led_task(void *arg)
{
    uint32_t last = UINT32_MAX;
    for (;;) {
        uint32_t now = (uint32_t)(xTaskGetTickCount() * portTICK_PERIOD_MS);
        uint32_t l = level(mode, now - mode_started) * MAX_LEVEL / 255;
        uint32_t c = colour;
        uint32_t r = ((c >> 16) & 0xFF) * l / 255;
        uint32_t g = ((c >> 8) & 0xFF) * l / 255;
        uint32_t b = (c & 0xFF) * l / 255;
        uint32_t packed = r << 16 | g << 8 | b;
        if (packed != last) {
            led_strip_set_pixel(strip, 0, r, g, b);
            led_strip_refresh(strip);
            last = packed;
        }
        vTaskDelay(pdMS_TO_TICKS(FRAME_MS));
    }
}

esp_err_t led_init(void)
{
    led_strip_config_t strip_config = {
        .strip_gpio_num = BOARD_RGB_LED_GPIO,
        .max_leds = 1,
    };
    led_strip_rmt_config_t rmt_config = {
        .resolution_hz = 10 * 1000 * 1000,
    };
    esp_err_t err = led_strip_new_rmt_device(&strip_config, &rmt_config, &strip);
    if (err != ESP_OK) {
        ESP_LOGW(TAG, "No status LED: %s", esp_err_to_name(err));
        return err;
    }
    led_strip_clear(strip);
#if !CONFIG_PV_STATUS_LED
    ESP_LOGI(TAG, "Status LED off (CONFIG_PV_STATUS_LED)");
    return ESP_OK;
#endif
    return xTaskCreate(led_task, "led", 2560, NULL, 2, NULL) == pdPASS ? ESP_OK : ESP_ERR_NO_MEM;
}

void led_show(uint32_t rgb, led_mode_t m)
{
    if (rgb == colour && m == mode) {
        return;
    }
    colour = rgb;
    mode_started = (uint32_t)(xTaskGetTickCount() * portTICK_PERIOD_MS);
    mode = m;
}
