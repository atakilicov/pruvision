#pragma once

// Broadcast tokens (sdd/device-protocol.md §3.2). Must match
// apps/api/src/shared/identifiers/window-token.ts and qr-token.ts:
//
//   token = first N bytes of HMAC-SHA256(identifierSecret, "PV1|" purpose "|" u8(window))

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include "esp_err.h"

#define TOKEN_SECRET_BYTES     32
#define TOKEN_BLE_BYTES        16
#define TOKEN_QR_MAC_BYTES     12
#define TOKEN_SESSION_ID_BYTES 16
#define TOKEN_QR_PAYLOAD_MAX   64

esp_err_t token_ble(const uint8_t secret[TOKEN_SECRET_BYTES], uint8_t window, uint8_t out[TOKEN_BLE_BYTES]);

/** "pvq1.<sessionId base64url>.<window>.<mac base64url>", NUL-terminated. */
esp_err_t token_qr_payload(const uint8_t secret[TOKEN_SECRET_BYTES], const uint8_t session_id[TOKEN_SESSION_ID_BYTES],
                           uint8_t window, char out[TOKEN_QR_PAYLOAD_MAX]);

/** Unpadded base64url; dst_size counts the padding and the NUL. Returns the length, 0 on failure. */
size_t token_base64url(const uint8_t *src, size_t len, char *dst, size_t dst_size);

/** Parses "0193a5f0-1111-7aaa-8bbb-000000000001" into 16 bytes. */
esp_err_t token_parse_uuid(const char *uuid, uint8_t out[TOKEN_SESSION_ID_BYTES]);

/** Checks the test vectors of device-protocol.md §3.2 and logs each result. */
bool token_self_test(void);
