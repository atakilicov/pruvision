#include "tokens.h"

#include <stdio.h>
#include <string.h>
#include "esp_log.h"
#include "mbedtls/base64.h"
#include "psa/crypto.h"

static const char *TAG = "tokens";

static esp_err_t derive(const uint8_t secret[TOKEN_SECRET_BYTES], const char *purpose, uint8_t window, uint8_t *out,
                        size_t out_len)
{
    if (psa_crypto_init() != PSA_SUCCESS) {
        return ESP_FAIL;
    }

    uint8_t message[16];
    int prefix_len = snprintf((char *)message, sizeof(message), "PV1|%s|", purpose);
    message[prefix_len] = window;

    psa_key_attributes_t attributes = PSA_KEY_ATTRIBUTES_INIT;
    psa_set_key_type(&attributes, PSA_KEY_TYPE_HMAC);
    psa_set_key_usage_flags(&attributes, PSA_KEY_USAGE_SIGN_MESSAGE);
    psa_set_key_algorithm(&attributes, PSA_ALG_HMAC(PSA_ALG_SHA_256));

    mbedtls_svc_key_id_t key;
    if (psa_import_key(&attributes, secret, TOKEN_SECRET_BYTES, &key) != PSA_SUCCESS) {
        return ESP_FAIL;
    }
    uint8_t mac[PSA_HASH_LENGTH(PSA_ALG_SHA_256)];
    size_t mac_len;
    psa_status_t status =
        psa_mac_compute(key, PSA_ALG_HMAC(PSA_ALG_SHA_256), message, prefix_len + 1, mac, sizeof(mac), &mac_len);
    psa_destroy_key(key);
    if (status != PSA_SUCCESS) {
        return ESP_FAIL;
    }
    memcpy(out, mac, out_len);
    return ESP_OK;
}

esp_err_t token_ble(const uint8_t secret[TOKEN_SECRET_BYTES], uint8_t window, uint8_t out[TOKEN_BLE_BYTES])
{
    return derive(secret, "BLE", window, out, TOKEN_BLE_BYTES);
}

/** Unpadded base64url, NUL-terminated. Returns the number of characters written. */
static size_t base64url(const uint8_t *src, size_t len, char *dst, size_t dst_size)
{
    size_t written = 0;
    if (mbedtls_base64_encode((unsigned char *)dst, dst_size, &written, src, len) != 0) {
        return 0;
    }
    while (written > 0 && dst[written - 1] == '=') {
        written--;
    }
    dst[written] = '\0';
    for (size_t i = 0; i < written; i++) {
        if (dst[i] == '+') {
            dst[i] = '-';
        } else if (dst[i] == '/') {
            dst[i] = '_';
        }
    }
    return written;
}

esp_err_t token_qr_payload(const uint8_t secret[TOKEN_SECRET_BYTES], const uint8_t session_id[TOKEN_SESSION_ID_BYTES],
                           uint8_t window, char out[TOKEN_QR_PAYLOAD_MAX])
{
    uint8_t mac[TOKEN_QR_MAC_BYTES];
    esp_err_t err = derive(secret, "QR", window, mac, sizeof(mac));
    if (err != ESP_OK) {
        return err;
    }
    char id[25];
    char mac_text[17];
    if (base64url(session_id, TOKEN_SESSION_ID_BYTES, id, sizeof(id)) == 0 ||
        base64url(mac, sizeof(mac), mac_text, sizeof(mac_text)) == 0) {
        return ESP_FAIL;
    }
    snprintf(out, TOKEN_QR_PAYLOAD_MAX, "pvq1.%s.%u.%s", id, window, mac_text);
    return ESP_OK;
}

static int hex_value(char c)
{
    if (c >= '0' && c <= '9') {
        return c - '0';
    }
    if (c >= 'a' && c <= 'f') {
        return c - 'a' + 10;
    }
    if (c >= 'A' && c <= 'F') {
        return c - 'A' + 10;
    }
    return -1;
}

esp_err_t token_parse_uuid(const char *uuid, uint8_t out[TOKEN_SESSION_ID_BYTES])
{
    size_t n = 0;
    for (const char *p = uuid; *p != '\0'; p++) {
        if (*p == '-') {
            continue;
        }
        int high = hex_value(p[0]);
        int low = p[1] != '\0' ? hex_value(p[1]) : -1;
        if (high < 0 || low < 0 || n == TOKEN_SESSION_ID_BYTES) {
            return ESP_ERR_INVALID_ARG;
        }
        out[n++] = (uint8_t)(high << 4 | low);
        p++;
    }
    return n == TOKEN_SESSION_ID_BYTES ? ESP_OK : ESP_ERR_INVALID_ARG;
}

static bool check(const char *name, const char *actual, const char *expected)
{
    bool ok = strcmp(actual, expected) == 0;
    if (ok) {
        ESP_LOGI(TAG, "%s OK  %s", name, actual);
    } else {
        ESP_LOGE(TAG, "%s FAIL got %s, expected %s", name, actual, expected);
    }
    return ok;
}

bool token_self_test(void)
{
    static const struct {
        uint8_t window;
        const char *hex;
    } ble_vectors[] = {
        {1, "3e95d5675d6e8680ceb4dcb9df39ef6d"},
        {2, "97878c9aa06d05856e0cee3cf4d11d59"},
        {4, "78524d65dd012a8adeb1e14d5b1f821e"},
    };

    uint8_t secret[TOKEN_SECRET_BYTES];
    for (int i = 0; i < TOKEN_SECRET_BYTES; i++) {
        secret[i] = (uint8_t)i;
    }

    bool ok = true;
    for (size_t v = 0; v < sizeof(ble_vectors) / sizeof(ble_vectors[0]); v++) {
        uint8_t token[TOKEN_BLE_BYTES];
        char hex[TOKEN_BLE_BYTES * 2 + 1] = "";
        if (token_ble(secret, ble_vectors[v].window, token) == ESP_OK) {
            for (int i = 0; i < TOKEN_BLE_BYTES; i++) {
                sprintf(hex + i * 2, "%02x", token[i]);
            }
        }
        char name[16];
        snprintf(name, sizeof(name), "bleToken(%u)", ble_vectors[v].window);
        ok &= check(name, hex, ble_vectors[v].hex);
    }

    uint8_t session_id[TOKEN_SESSION_ID_BYTES];
    char payload[TOKEN_QR_PAYLOAD_MAX] = "";
    if (token_parse_uuid("0193a5f0-1111-7aaa-8bbb-000000000001", session_id) == ESP_OK) {
        token_qr_payload(secret, session_id, 2, payload);
    }
    ok &= check("qrPayload(2)", payload, "pvq1.AZOl8BEReqqLuwAAAAAAAQ.2.VFgZhhWHf3O5lSSL");
    return ok;
}
