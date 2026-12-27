#include <stdlib.h>
#include <time.h>

#include "beacon.h"
#include "ble_setup.h"
#include "button.h"
#include "display.h"
#include "identity.h"
#include "led.h"
#include "master.h"
#include "net.h"
#include "provisioning.h"
#include "settings.h"
#include "timesync.h"
#include "tokens.h"
#include "ui.h"
#include "usb_setup.h"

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

/** The Wi-Fi problem screen: retrying, or no network set yet. */
static void show_no_wifi(void)
{
    const char *ssid = settings_get()->ssid;
    if (ssid[0]) {
        ui_show_status(UI_STEP_NO_WIFI, ssid);
    } else {
        ui_show_status(UI_STEP_SETUP_WIFI, identity_serial());
    }
}

/**
 * Waits for the network behind the setup code, which the app scans to set
 * another one. The code changes after each phone; without Bluetooth setup the
 * plain Wi-Fi screen stays. timeout_ms < 0: no limit.
 */
static bool wait_with_setup(int timeout_ms)
{
    uint32_t shown = 0;
    show_no_wifi();
    for (int waited = 0; timeout_ms < 0 || waited < timeout_ms; waited += 500) {
        uint32_t generation = ble_setup_generation();
        if (generation != shown) {
            char payload[BLE_SETUP_PAYLOAD_MAX];
            shown = ble_setup_payload(payload);
            ui_show_setup(payload);
        }
        if (net_wait_connected(500)) {
            return true;
        }
    }
    return false;
}

/** Wi-Fi and SNTP; both keep retrying in the background after the waits. */
static void connect(void)
{
    ESP_ERROR_CHECK(net_start());
    if (!settings_get()->ssid[0]) {
        // Until a network is set from the app, or over USB, which restarts the device.
        wait_with_setup(-1);
    }
    ui_show_status(UI_STEP_WIFI, settings_get()->ssid);
    if (!net_wait_connected(15000)) {
        ESP_LOGW(TAG, "No Wi-Fi yet, still trying in the background");
        wait_with_setup(45000);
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
    settings_load();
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
    if (usb_setup_start() != ESP_OK) {
        ESP_LOGW(TAG, "Setup over USB is not available");
    }

    if (!token_self_test()) {
        ESP_LOGE(TAG, "Token self-test FAILED, not broadcasting");
        ui_show_status(UI_STEP_SELF_TEST_FAILED, identity_serial());
        return;
    }
    ESP_ERROR_CHECK(beacon_init(ble_setup_services()));
    if (ble_setup_start() != ESP_OK) {
        ESP_LOGW(TAG, "Setup over Bluetooth is not available");
    }
    connect();

    if (!identity_load(&identity)) {
        ESP_LOGI(TAG, "Not claimed yet: Provisioning");
        // Enrolment needs the network and valid certificate dates, i.e. reliable time.
        while (!net_is_connected() || !timesync_is_reliable()) {
            if (!net_is_connected()) {
                wait_with_setup(-1);
            }
            ui_show_status(UI_STEP_TIME, NULL);
            timesync_wait(15000);
        }
        if (provisioning_run(&identity) != ESP_OK) {
            return;
        }
    }
    ESP_LOGI(TAG, "Device %s", identity.device_id);
    master_run(&identity);
}
