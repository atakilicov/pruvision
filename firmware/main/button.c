#include "button.h"

#include "beacon.h"
#include "board.h"
#include "display.h"
#include "driver/gpio.h"
#include "driver/rtc_io.h"
#include "esp_log.h"
#include "esp_sleep.h"
#include "esp_system.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "identity.h"
#include "led.h"
#include "nvs_flash.h"
#include "ui.h"

static const char *TAG = "button";

#define POLL_MS       20
#define DEBOUNCE_MS   40
#define SHORT_MAX_MS  1000
#define POWER_OFF_MS  3000
#define RESET_MS      10000
#define LOCKED_SHOW_MS 2000
// Time for a queued MQTT event to leave before restarting or sleeping.
#define REPORT_FLUSH_MS 600

static button_handlers_t handlers;

static bool pressed(void)
{
    return gpio_get_level(BOARD_BUTTON_GPIO) == 0 || gpio_get_level(BOARD_BOOT_BUTTON_GPIO) == 0;
}

static void report(const char *event)
{
    ESP_LOGI(TAG, "%s", event);
    if (handlers.report) {
        handlers.report(event);
        vTaskDelay(pdMS_TO_TICKS(REPORT_FLUSH_MS));
    }
}

static void restart(void)
{
    report("BUTTON_RESTART");
    beacon_stop();
    ui_show_status(UI_STEP_RESTARTING, NULL);
    vTaskDelay(pdMS_TO_TICKS(800));
    esp_restart();
}

static void power_off(void)
{
    report("BUTTON_POWER_OFF");
    beacon_stop();
    led_show(0, LED_OFF);
    vTaskDelay(pdMS_TO_TICKS(100)); // let the LED task write the last frame
    display_set_power(false);
    // Wake on the next press: the button pulls the RTC GPIO low.
    rtc_gpio_pullup_en(BOARD_BUTTON_GPIO);
    rtc_gpio_pulldown_dis(BOARD_BUTTON_GPIO);
    esp_sleep_enable_ext0_wakeup(BOARD_BUTTON_GPIO, 0);
    ESP_LOGI(TAG, "Deep sleep until the button is pressed");
    esp_deep_sleep_start();
}

static void factory_reset(void)
{
    report("BUTTON_FACTORY_RESET");
    beacon_stop();
    // Credentials, the pending enrolment, the network set over USB (the build's values apply
    // again) and the PHY calibration.
    nvs_flash_erase();
    vTaskDelay(pdMS_TO_TICKS(500));
    esp_restart();
}

static void show_locked(void)
{
    report("BUTTON_LOCKED");
    ui_show_status(UI_STEP_BUTTON_LOCKED, NULL);
    vTaskDelay(pdMS_TO_TICKS(LOCKED_SHOW_MS));
    if (handlers.redraw) {
        handlers.redraw();
    }
}

static void button_task(void *arg)
{
    for (;;) {
        // Wait for a press that lasts beyond the debounce time.
        while (!pressed()) {
            vTaskDelay(pdMS_TO_TICKS(POLL_MS));
        }
        vTaskDelay(pdMS_TO_TICKS(DEBOUNCE_MS));
        if (!pressed()) {
            continue;
        }
        if (handlers.locked && handlers.locked()) {
            show_locked();
            while (pressed()) {
                vTaskDelay(pdMS_TO_TICKS(POLL_MS));
            }
            continue;
        }

        TickType_t start = xTaskGetTickCount();
        int stage = 0; // 1 = power off armed, 2 = factory reset armed
        while (pressed()) {
            uint32_t held = (xTaskGetTickCount() - start) * portTICK_PERIOD_MS;
            if (stage < 2 && held >= RESET_MS) {
                stage = 2;
                ui_show_status(UI_STEP_FACTORY_RESET, identity_serial());
            } else if (stage < 1 && held >= POWER_OFF_MS) {
                stage = 1;
                ui_show_status(UI_STEP_POWERING_OFF, NULL);
            }
            vTaskDelay(pdMS_TO_TICKS(POLL_MS));
        }
        uint32_t held = (xTaskGetTickCount() - start) * portTICK_PERIOD_MS;

        if (stage == 2) {
            factory_reset();
        } else if (stage == 1) {
            power_off();
        } else if (held < SHORT_MAX_MS) {
            restart();
        } else if (handlers.redraw) {
            // Released between 1 and 3 s: nothing to do.
            handlers.redraw();
        }
    }
}

esp_err_t button_start(const button_handlers_t *h)
{
    handlers = *h;
    rtc_gpio_deinit(BOARD_BUTTON_GPIO); // back to a digital GPIO after a deep-sleep wake
    const gpio_config_t config = {
        .pin_bit_mask = (1ULL << BOARD_BUTTON_GPIO) | (1ULL << BOARD_BOOT_BUTTON_GPIO),
        .mode = GPIO_MODE_INPUT,
        .pull_up_en = GPIO_PULLUP_ENABLE,
    };
    esp_err_t err = gpio_config(&config);
    if (err != ESP_OK) {
        return err;
    }
    if (esp_sleep_get_wakeup_causes() & BIT(ESP_SLEEP_WAKEUP_EXT0)) {
        ESP_LOGI(TAG, "Woken by the button");
        // Wait for the waking press to end, so it is not taken as a restart.
        while (pressed()) {
            vTaskDelay(pdMS_TO_TICKS(POLL_MS));
        }
    }
    return xTaskCreate(button_task, "button", 4096, NULL, 4, NULL) == pdPASS ? ESP_OK : ESP_ERR_NO_MEM;
}
