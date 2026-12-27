#include "timesync.h"

#include <sys/time.h>
#include <time.h>
#include "esp_event.h"
#include "esp_log.h"
#include "esp_netif.h"
#include "esp_netif_sntp.h"
#include "esp_timer.h"
#include "sdkconfig.h"

static const char *TAG = "time";

#define RELIABLE_FOR_US (24LL * 60 * 60 * 1000 * 1000)

static volatile int64_t last_sync_us = -1;

static void on_sync(struct timeval *tv)
{
    last_sync_us = esp_timer_get_time();
    struct tm utc;
    gmtime_r(&tv->tv_sec, &utc);
    char text[32];
    strftime(text, sizeof(text), "%Y-%m-%dT%H:%M:%SZ", &utc);
    ESP_LOGI(TAG, "SNTP sync, UTC %s", text);
}

/**
 * Without a network the retries back off to minutes. Ask again as soon as there
 * is one: the device stays in Safe Hold until it has the time.
 */
static void on_got_ip(void *arg, esp_event_base_t base, int32_t id, void *data)
{
    if (!timesync_is_reliable()) {
        esp_netif_sntp_start();
    }
}

esp_err_t timesync_start(void)
{
    esp_sntp_config_t config = ESP_NETIF_SNTP_DEFAULT_CONFIG(CONFIG_PV_NTP_SERVER);
    config.sync_cb = on_sync;
    esp_err_t err = esp_netif_sntp_init(&config);
    if (err != ESP_OK) {
        return err;
    }
    return esp_event_handler_register(IP_EVENT, IP_EVENT_STA_GOT_IP, on_got_ip, NULL);
}

bool timesync_wait(int timeout_ms)
{
    return esp_netif_sntp_sync_wait(pdMS_TO_TICKS(timeout_ms)) == ESP_OK;
}

bool timesync_is_reliable(void)
{
    int64_t last = last_sync_us;
    return last >= 0 && esp_timer_get_time() - last < RELIABLE_FOR_US;
}
