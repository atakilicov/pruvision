#include "usb_setup.h"

#include <stdio.h>
#include "cJSON.h"
#include "driver/usb_serial_jtag.h"
#include "driver/usb_serial_jtag_vfs.h"
#include "esp_log.h"
#include "esp_system.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "setup_commands.h"
#include "ui.h"

static const char *TAG = "usb_setup";

#define REQUEST_MAX 512
#define RESTART_MS  500

static void reply(cJSON *json)
{
    char *text = cJSON_PrintUnformatted(json);
    cJSON_Delete(json);
    if (text) {
        // A leading newline ends a log line that may be half written.
        printf("\n@pv %s\n", text);
        fflush(stdout);
        cJSON_free(text);
    }
}

static void handle_line(const char *line)
{
    cJSON *request = cJSON_Parse(line);
    if (!cJSON_IsObject(request)) {
        cJSON_Delete(request);
        return; // not for us (a terminal, stray bytes)
    }
    bool saved;
    reply(setup_handle(request, SETUP_USB, &saved));
    cJSON_Delete(request);
    if (saved) {
        ESP_LOGI(TAG, "Restarting with the new settings");
        ui_show_status(UI_STEP_RESTARTING, NULL);
        vTaskDelay(pdMS_TO_TICKS(RESTART_MS));
        esp_restart();
    }
}

static void setup_task(void *arg)
{
    static char line[REQUEST_MAX];
    size_t len = 0;
    bool overflow = false;
    for (;;) {
        uint8_t byte;
        if (usb_serial_jtag_read_bytes(&byte, 1, portMAX_DELAY) != 1) {
            continue;
        }
        if (byte == '\n' || byte == '\r') {
            if (len > 0 && !overflow) {
                line[len] = '\0';
                handle_line(line);
            }
            len = 0;
            overflow = false;
        } else if (len < REQUEST_MAX - 1) {
            line[len++] = (char)byte;
        } else {
            overflow = true;
        }
    }
}

esp_err_t usb_setup_start(void)
{
    usb_serial_jtag_driver_config_t config = USB_SERIAL_JTAG_DRIVER_CONFIG_DEFAULT();
    config.rx_buffer_size = 1024;
    esp_err_t err = usb_serial_jtag_driver_install(&config);
    if (err != ESP_OK) {
        return err;
    }
    // The log shares the port: with the driver installed it must write through it too.
    usb_serial_jtag_vfs_use_driver();
    return xTaskCreate(setup_task, "usb_setup", 6144, NULL, 3, NULL) == pdPASS ? ESP_OK : ESP_ERR_NO_MEM;
}
