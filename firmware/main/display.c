#include "display.h"

#include "board.h"
#include "driver/gpio.h"
#include "driver/spi_master.h"
#include "esp_check.h"
#include "esp_lcd_gc9a01.h"
#include "esp_lcd_panel_io.h"
#include "esp_lcd_panel_ops.h"
#include "esp_lvgl_port.h"

static const char *TAG = "display";

#define DRAW_LINES 40

static esp_lcd_panel_handle_t panel;

esp_err_t display_init(void)
{
    gpio_config_t bl = {
        .mode = GPIO_MODE_OUTPUT,
        .pin_bit_mask = 1ULL << BOARD_LCD_PIN_BL,
    };
    // Released here after a wake from deep sleep (display_set_power holds it low).
    gpio_hold_dis(BOARD_LCD_PIN_BL);
    ESP_RETURN_ON_ERROR(gpio_config(&bl), TAG, "backlight gpio");
    gpio_set_level(BOARD_LCD_PIN_BL, 0);

    const spi_bus_config_t bus = GC9A01_PANEL_BUS_SPI_CONFIG(BOARD_LCD_PIN_SCLK, BOARD_LCD_PIN_MOSI,
                                                             BOARD_LCD_H_RES * DRAW_LINES * sizeof(uint16_t));
    ESP_RETURN_ON_ERROR(spi_bus_initialize(BOARD_LCD_HOST, &bus, SPI_DMA_CH_AUTO), TAG, "spi bus");

    // esp_lvgl_port registers its own transfer-done callback.
    esp_lcd_panel_io_spi_config_t io_config = GC9A01_PANEL_IO_SPI_CONFIG(BOARD_LCD_PIN_CS, BOARD_LCD_PIN_DC, NULL, NULL);
    io_config.pclk_hz = BOARD_LCD_PCLK_HZ;
    esp_lcd_panel_io_handle_t io;
    ESP_RETURN_ON_ERROR(esp_lcd_new_panel_io_spi((esp_lcd_spi_bus_handle_t)BOARD_LCD_HOST, &io_config, &io), TAG,
                        "panel io");

    const esp_lcd_panel_dev_config_t panel_config = {
        .reset_gpio_num = BOARD_LCD_PIN_RST,
        .rgb_ele_order = LCD_RGB_ELEMENT_ORDER_BGR,
        .bits_per_pixel = 16,
    };
    ESP_RETURN_ON_ERROR(esp_lcd_new_panel_gc9a01(io, &panel_config, &panel), TAG, "panel");
    ESP_RETURN_ON_ERROR(esp_lcd_panel_reset(panel), TAG, "reset");
    ESP_RETURN_ON_ERROR(esp_lcd_panel_init(panel), TAG, "init");
    ESP_RETURN_ON_ERROR(esp_lcd_panel_invert_color(panel, true), TAG, "invert");
    ESP_RETURN_ON_ERROR(esp_lcd_panel_mirror(panel, true, false), TAG, "mirror");
    ESP_RETURN_ON_ERROR(esp_lcd_panel_disp_on_off(panel, true), TAG, "on");

    const lvgl_port_cfg_t port_config = ESP_LVGL_PORT_INIT_CONFIG();
    ESP_RETURN_ON_ERROR(lvgl_port_init(&port_config), TAG, "lvgl port");

    const lvgl_port_display_cfg_t disp_config = {
        .io_handle = io,
        .panel_handle = panel,
        .buffer_size = BOARD_LCD_H_RES * DRAW_LINES,
        .double_buffer = true,
        .hres = BOARD_LCD_H_RES,
        .vres = BOARD_LCD_V_RES,
        .rotation = {.mirror_x = true},
        .color_format = LV_COLOR_FORMAT_RGB565,
        .flags = {.buff_dma = true, .swap_bytes = true},
    };
    ESP_RETURN_ON_FALSE(lvgl_port_add_disp(&disp_config), ESP_FAIL, TAG, "lvgl display");

    gpio_set_level(BOARD_LCD_PIN_BL, 1);
    return ESP_OK;
}

void display_set_power(bool on)
{
    if (!panel) {
        return;
    }
    gpio_hold_dis(BOARD_LCD_PIN_BL);
    if (on) {
        esp_lcd_panel_disp_sleep(panel, false);
        esp_lcd_panel_disp_on_off(panel, true);
        gpio_set_level(BOARD_LCD_PIN_BL, 1);
    } else {
        gpio_set_level(BOARD_LCD_PIN_BL, 0);
        esp_lcd_panel_disp_on_off(panel, false);
        esp_lcd_panel_disp_sleep(panel, true);
        // Keep the backlight off through deep sleep.
        gpio_hold_en(BOARD_LCD_PIN_BL);
    }
}
