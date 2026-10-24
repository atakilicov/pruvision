#pragma once

// Waveshare ESP32-S3-Zero + GC9A01 1.28" round TFT (240x240).
// SCLK/MOSI/CS sit on the SPI2 IO_MUX pins (GPIO12/11/10).

#define BOARD_LCD_HOST     SPI2_HOST
#define BOARD_LCD_PIN_SCLK 12
#define BOARD_LCD_PIN_MOSI 11
#define BOARD_LCD_PIN_CS   10
#define BOARD_LCD_PIN_DC   9
#define BOARD_LCD_PIN_RST  8
#define BOARD_LCD_PIN_BL   7 // Only on modules with a BLK/BL pin; harmless otherwise.

#define BOARD_LCD_H_RES 240
#define BOARD_LCD_V_RES 240

// 20 MHz is safe over loose jumper wires; raise it once the display is on a soldered board.
#define BOARD_LCD_PCLK_HZ (20 * 1000 * 1000)

#define BOARD_RGB_LED_GPIO 21

// Reset / power button to GND (internal pull-up). An RTC GPIO, so it can wake the board from deep sleep.
#define BOARD_BUTTON_GPIO 4
// The on-board BOOT button (GPIO0) acts as the same button, handy before the real one is wired.
// It does not wake the board from deep sleep: GPIO0 is a strapping pin, and holding it during
// the wake would enter the ROM download mode. Wake with the real button or RESET.
#define BOARD_BOOT_BUTTON_GPIO 0
