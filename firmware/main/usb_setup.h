#pragma once

// Setup over USB (device-protocol.md §1.1): the web panel talks to the device
// through the USB serial port (Web Serial) to read its state, scan for Wi-Fi
// networks and set the network and the server. One JSON object per line in
// each direction; the device's answers start with "@pv " so they stand out
// from the log on the same port.

#include "esp_err.h"

/** Starts the listener task; call after settings_load and before the network waits. */
esp_err_t usb_setup_start(void);
