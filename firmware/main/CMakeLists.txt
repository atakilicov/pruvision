idf_component_register(SRCS "main.c" "master.c" "provisioning.c" "identity.c" "link.c" "schedule.c"
                            "display.c" "ui.c" "led.c" "button.c" "tokens.c" "beacon.c" "net.c" "timesync.c" "pv_brand.c"
                            "settings.c" "setup_commands.c" "usb_setup.c" "ble_setup.c"
                            "fonts/pv_m14.c" "fonts/pv_m15.c" "fonts/pv_sb15.c" "fonts/pv_sb18.c"
                            "fonts/pv_num56.c" "fonts/pv_code44.c"
                            "fonts/pv_course32.c" "fonts/pv_course26.c"
                            "fonts/pv_icon20.c" "fonts/pv_icon40.c" "fonts/pv_icon64.c"
                       INCLUDE_DIRS "."
                       REQUIRES esp_lcd esp_driver_spi esp_driver_gpio mbedtls bt nvs_flash esp_wifi esp_netif
                                esp_event esp_timer esp_http_client esp_driver_usb_serial_jtag)
