#include <stdlib.h>
#include <time.h>

#include "beacon.h"
#include "button.h"
#include "display.h"
#include "identity.h"
#include "led.h"
#include "master.h"
#include "net.h"
#include "provisioning.h"
#include "timesync.h"
#include "tokens.h"
#include "ui.h"

#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "nvs_flash.h"
#include "sdkconfig.h"

static const char *TAG = "main";

static identity_t identity;

static void init_nvs(void)
{
    esp_err_t err = nvs_flash_init();
    if (err == ESP_ERR_NVS_NO_FREE_PAGES || err == ESP_ERR_NVS_NEW_VERSION_FOUND) {
        ESP_ERROR_CHECK(nvs_flash_erase());
        err = nvs_flash_init();
    }
    ESP_ERROR_CHECK(err);
}

/** Wi-Fi and SNTP; both keep retrying in the background after the waits. */
static void connect(void)
{
    ui_show_status(UI_STEP_WIFI, CONFIG_PV_WIFI_SSID);
    if (net_start() != ESP_OK) {
        ui_show_status(UI_STEP_NO_WIFI, CONFIG_PV_WIFI_SSID);
        return;
    }
    if (!net_wait_connected(15000)) {
        ESP_LOGW(TAG, "No Wi-Fi yet, still trying in the background");
        ui_show_status(UI_STEP_NO_WIFI, CONFIG_PV_WIFI_SSID);
        net_wait_connected(45000);
    }
    // SNTP is started either way; it syncs as soon as the network comes up.
    ESP_ERROR_CHECK(timesync_start());
    if (!net_is_connected()) {
        return; // without time the master shows Safe Hold until the network is back
    }
    ui_show_status(UI_STEP_TIME, NULL);
    if (!timesync_wait(15000)) {
        ESP_LOGW(TAG, "No SNTP sync yet");
    }
}

void app_main(void)
{
    init_nvs();
    identity_init();
    setenv("TZ", CONFIG_PV_TZ, 1);
    tzset();

    ESP_ERROR_CHECK(display_init());
#if CONFIG_PV_LOCALE_TR
    ESP_ERROR_CHECK(ui_init(UI_LOCALE_TR));
#else
    ESP_ERROR_CHECK(ui_init(UI_LOCALE_EN));
#endif
    led_init();
    ui_show_boot("v" FIRMWARE_VERSION);
    const button_handlers_t button = {
        .locked = master_window_open,
        .report = master_report_event,
        .redraw = master_request_redraw,
    };
    ESP_ERROR_CHECK(button_start(&button));

    if (!token_self_test()) {
        ESP_LOGE(TAG, "Token self-test FAILED, not broadcasting");
        ui_show_status(UI_STEP_SELF_TEST_FAILED, identity_serial());
        return;
    }
    ESP_ERROR_CHECK(beacon_init());
    connect();

    if (!identity_load(&identity)) {
        ESP_LOGI(TAG, "Not claimed yet: Provisioning");
        // Enrolment needs the network and valid certificate dates, i.e. reliable time.
        if (!net_is_connected()) {
            ui_show_status(UI_STEP_NO_WIFI, CONFIG_PV_WIFI_SSID);
        } else if (!timesync_is_reliable()) {
            ui_show_status(UI_STEP_TIME, NULL);
        }
        while (!net_is_connected() || !timesync_is_reliable()) {
            vTaskDelay(pdMS_TO_TICKS(1000));
        }
        if (provisioning_run(&identity) != ESP_OK) {
            return;
        }
    }
    ESP_LOGI(TAG, "Device %s", identity.device_id);
    master_run(&identity);
}
