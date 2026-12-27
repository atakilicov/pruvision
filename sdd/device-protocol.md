# PRUVISION Physical Master Protocol

| | |
|---|---|
| Status | Draft 1, 24 Oct 2026 (input for SDD and WP5 firmware) |
| Audience | ESP32-C3 firmware (ESP-IDF) |
| Implemented by | `apps/api` (devices module): provisioning endpoints, MQTT handler, schedule builder |
| Related | `sdd/api-design.md` §7.1, §7.5, §8; RAD Fig. 12 (device states) |

Everything below is what the backend implements and tests today (`test/devices.e2e-spec.ts`, `test/devices-mqtt.e2e-spec.ts`). Items marked **open** depend on the BLE feasibility results (WP3) or later work.

## 1. Provisioning (UC-14, SCN-07)

Wi-Fi credentials and the server address are given locally, over USB from the web panel (§1.1) or over Bluetooth from the app (§1.2). Then:

1. **Generate keys and a code.**
   - Generate an **EC P-256** key pair and keep the private key in NVS (encrypted flash if available). It never leaves the device.
   - Generate a pairing code: 8 characters of Crockford base32 (`0-9 A-H J K M N P-T V-Z`, no I, L, O, U).
   - Show `serial number` and the code on the display, e.g. `K7Q2-M9XD`.
2. **Enrol.** Send `POST {API}/api/v1/device-provisioning/enrolments` with a JSON body:

   ```json
   { "serialNumber": "PM-ESP32C3-0001", "pairingCode": "K7Q2M9XD",
     "csrPem": "-----BEGIN CERTIFICATE REQUEST-----\n…", "firmwareVersion": "1.0.0", "hwRevision": "A" }
   ```

   - The serial number must match `^[A-Z0-9][A-Z0-9-]{3,39}$`.
   - The CSR is PKCS#10 and self-signed with the device key; its subject is not used.

   | Response | Meaning |
   |---|---|
   | `202 { expiresAt, pollAfterSeconds }` | Accepted |
   | `422 PAIRING_CODE_FORMAT` / `CSR_INVALID` | Fix the request |
   | `409 DEVICE_ALREADY_REGISTERED` | The device must be decommissioned first |

   The code expires after **15 minutes**. Then generate a new code and enrol again.
3. **Wait for the admin.** The admin enters serial and code in the web panel (W07), and the backend signs the CSR.
4. **Poll.** Send `POST {API}/api/v1/device-provisioning/enrolments/{serialNumber}/poll` with `{ "pairingCode": "K7Q2M9XD" }` every `pollAfterSeconds`.

   | Response | Meaning |
   |---|---|
   | `202 { "status": "PENDING" }` | Keep polling |
   | `200 { "status": "CLAIMED", … }` | Claimed: body below |
   | `404 ENROLMENT_NOT_FOUND` | Expired: enrol again |

   ```json
   { "status": "CLAIMED", "deviceId": "0193…", "certificatePem": "…", "caCertificatePem": "…",
     "mqtt": { "host": "broker.example", "port": 8883, "topicRoot": "pv/v1/d/0193…" } }
   ```

   The certificate is available for 60 minutes after the claim. Store `deviceId`, `certificatePem`, `caCertificatePem` and `mqtt`. Its CN is the device ID; it is valid for one year and has `clientAuth` usage.
5. Move to **CONNECTING** (Fig. 12).

The endpoints are rate-limited per IP.

### 1.1 Setup over USB (Web Serial)

The panel's "Set up over USB" page (`/devices/usb`, Chrome or Edge) talks to a device plugged into the admin's computer through its built-in USB serial port (Espressif VID `0x303A`). It works in every state, before and after registration.

- One JSON object per line in each direction. The device's log shares the port, so its answers are prefixed with `@pv ` and may start in the middle of a log line; a request's `id` comes back in its answer.
- Opening the port restarts the device (macOS raises DTR/RTS on open). The panel therefore asks `info` again until the device answers.

| Request | Answer |
|---|---|
| `{"id":1,"cmd":"info"}` | `{"type":"info","id":1,"serial","firmware","hwRevision","wifi":{"ssid","connected","ip","rssi","problem"},"server":{"apiUrl","mqttHost"},"deviceId","pairingCode","state","brokerConnected","timeReliable","windowOpen"}` |
| `{"id":2,"cmd":"scan"}` | `{"type":"scan","id":2,"networks":[{"ssid","rssi","secure"}]}`, strongest first, each name once |
| `{"id":3,"cmd":"set","ssid","password","apiUrl","mqttHost"}` | `{"type":"saved","id":3}`, then the device restarts |
| anything else | `{"type":"error","id":…,"error":"UNKNOWN_COMMAND"}` |

- `wifi.problem`: `NO_NETWORK` (none set), `NO_AP_FOUND`, `AUTH_FAILED`, `OTHER`, or `null`.
- `set` errors: `SSID_INVALID`, `PASSWORD_INVALID` (1–7 or more than 63 characters), `API_URL_INVALID` (not `http(s)://`), `MQTT_HOST_INVALID`, `WINDOW_OPEN` (refused while a window is broadcast, like the button), `STORAGE_FAILED`. Without `password` the stored one is kept, but only for the same network.
- The settings live in NVS (`pv_net`) and replace the build's development values (`sdkconfig.local`). `mqttHost` overrides the broker host received at the claim, so a registered device follows a server that moved without being registered again. A factory reset erases them.
- The panel fills `apiUrl` and `mqttHost` from `GET /api/v1/devices/server-address`: `API_PUBLIC_URL` and `MQTT_PUBLIC_HOST`, where `localhost` stands for the server's current LAN address. In development `make up` adds that address to the broker certificate when it is missing.

### 1.2 Setup over Bluetooth (app)

While there is no Wi-Fi, the display shows a QR code and the device accepts one phone over BLE GATT. The app (instructor: Account → Set up Wi-Fi) scans the code, connects and uses the commands of §1.1. The device stays on while it changes the network, so the app sees whether it worked.

- **Code:** `pvs1.<serial>.<key>`. The key is 16 random bytes as unpadded base64url. It exists only on the display, and it is replaced after every phone that used it and at every start.
- **When:** no network is set; Wi-Fi did not connect within 15 s after a start; or Wi-Fi has been lost for 10 s while the device has nothing to broadcast (CONNECTING, CONFIG_SYNC, SAFE_HOLD). Window tokens take precedence over setup advertising.
- **Advertising:** connectable; service UUID `8bc0f41c-08a8-4f2b-ae9f-6033c7726341`; the serial number as the name in the scan response.
- **Characteristics:** requests `d5f6dde7-c165-442b-a5f9-03f70e0e5237` (write), answers `e23db3c2-c61c-470d-ad1f-c4e5e487a3fa` (notify).
- **Encryption:** each message is JSON sealed with AES-128-GCM: 12-byte nonce, ciphertext, 16-byte tag. The additional data is `pvs1>` for requests and `pvs1<` for answers. A request that does not open with the key ends the connection, as does a phone that sends no valid request within 15 s.
- **Framing:** every write and notification starts with a flag byte (`0x01` first, `0x02` last part of a message).
- **`id`** is required and must rise within a connection, so a recorded request cannot be repeated.
- **`set`** answers `saved` and joins the network without a restart; the app then polls `info` (`wifi.connected`, `wifi.problem`). A registered device refuses `apiUrl` and `mqttHost` with `SERVER_LOCKED`: whoever stands in front of the display can bring it back online but not point it at another server. An unregistered one takes the server of the app.
- The radio is 2.4 GHz only, and enterprise networks (802.1X, e.g. eduroam) are not supported.

## 2. MQTT connection

| Setting | Value |
|---|---|
| Protocol | **MQTT 3.1.1** over TLS 1.2+ (`mqtts://host:8883`) |
| Client certificate | The client certificate and key from provisioning |
| Broker verification | Verify the broker with `caCertificatePem` (the broker certificate is signed by the same CA) |
| Client ID | `deviceId` |
| Clean session | `false`, so QoS 1 messages wait for a short disconnection |
| Keep-alive | 30 s |
| Last Will | topic `pv/v1/d/{deviceId}/status`, payload `{"state":"OFFLINE"}`, QoS 1, not retained |

The broker (Mosquitto, `infra/mosquitto/`) uses the certificate CN as the user name. The ACL lets a device read and write only its own topics:

| Topic (`pv/v1/d/{deviceId}/…`) | Direction | QoS | Retained |
|---|---|---|---|
| `schedule` | backend → device | 1 | yes |
| `config/desired` | backend → device | 1 | yes |
| `cmd` | backend → device | 1 | no |
| `time/res` | backend → device | 0 | no |
| `ota` | backend → device | 1 | no |
| `live` | backend → device | 0 | no |
| `status` | device → backend | 1 | no |
| `events` | device → backend | 1 | no |
| `config/reported` | device → backend | 1 | no |
| `cmd/ack` | device → backend | 1 | no |
| `time/req` | device → backend | 0 | no |
| `ota/status` | device → backend | 1 | no |

Subscribe to the five backend → device topics right after connecting. Retained `schedule` and `config/desired` arrive immediately. An **empty retained message** on `schedule` means the device was decommissioned: delete the schedule and secrets, stop broadcasting, and return to Provisioning.

The backend accepts payloads up to 16 KB of JSON and ignores anything malformed.

## 3. Messages

### 3.1 `schedule` (backend → device)

```json
{
  "scheduleVersion": 1793944800,
  "validUntil": "2026-11-16T05:00:00.000Z",
  "roomName": "B-204",
  "sessions": [
    {
      "sessionId": "0193a5f0-1111-7aaa-8bbb-000000000001",
      "courseCode": "COMP4902",
      "startsAt": "2026-11-09T06:00:00.000Z",
      "endsAt": "2026-11-09T06:40:00.000Z",
      "toleranceMinutes": 5,
      "qrEnabled": false,
      "enrolled": 24,
      "courseTitle": "Bitirme Projesi I",
      "instructorName": "Dr. Mehmet Kaya",
      "identifierSecret": "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=",
      "windows": [
        { "index": 1, "startsAt": "2026-11-09T06:00:00.000Z", "endsAt": "2026-11-09T06:10:00.000Z" }
      ]
    }
  ]
}
```

- **Contents:**
  - Only Physical Master sessions of the device's room that are not over, for the next 7 days.
  - Times are UTC.
  - `identifierSecret` is 32 bytes, base64.
- **Windows are final.** The backend starts these sessions itself at `startsAt` with exactly these windows, so the device can follow them without asking (Offline Operation, NFR-R4).
- **Updates:** a new schedule is published whenever a session in the room changes (start, pause, resume, end, cancel, room or mode change), new sessions are generated, or a policy changes. After a pause, the shifted window times arrive in the new schedule. Always replace the whole schedule.
- **Broadcast rule:** at time `t`, broadcast the token of the window with `startsAt ≤ t < endsAt`. Broadcast nothing outside windows, and nothing for sessions missing from the schedule (cancelled or ended).

### 3.2 Broadcast tokens (api-design §7.1)

```
bleToken(w) = first 16 bytes of HMAC-SHA256(identifierSecret, "PV1|BLE|" || u8(w))
qrMac(w)    = first 12 bytes of HMAC-SHA256(identifierSecret, "PV1|QR|"  || u8(w))
QR payload  = "pvq1." base64url(sessionId as 16 bytes) "." w "." base64url(qrMac(w))
```

`u8(w)` is the window index as one byte. base64url has no padding.

**Test vectors**, verified with OpenSSL. Use `identifierSecret = 00 01 02 … 1f` (base64 `AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=`):

| Input | Output |
|---|---|
| `bleToken(1)` | `3e95d5675d6e8680ceb4dcb9df39ef6d` |
| `bleToken(2)` | `97878c9aa06d05856e0cee3cf4d11d59` |
| `bleToken(4)` | `78524d65dd012a8adeb1e14d5b1f821e` |
| QR, session `0193a5f0-1111-7aaa-8bbb-000000000001`, window 2 | `pvq1.AZOl8BEReqqLuwAAAAAAAQ.2.VFgZhhWHf3O5lSSL` |

**On-air encoding (decided 25 Oct 2026, WP3).** The student app submits the token as hex, all 16 bytes or the first 8; the backend accepts both.

| Packet | Content | Why |
|---|---|---|
| Advertising data (30 bytes) | Incomplete list of 128-bit UUIDs: the fixed PRUVISION UUID `0aee33cd-f46f-4fab-9f40-77fd713135c2`. Manufacturer specific data: company `0xFFFF` + the first 8 token bytes. No flags. | Passive scans see only this packet. iOS scans passively in the background and with the screen off ([Apple Developer Forums](https://developer.apple.com/forums/thread/776117)), and its background scan needs a known service UUID in it. Android's screen-off scan filters on the same UUID. |
| Scan response (22 bytes) | Incomplete list of 128-bit UUIDs: the token (text form = token hex as 8-4-4-4-12, bytes reversed on air). Complete local name `PV`. | Active scans (foreground) get all 16 bytes. |

- **Address:** each token is advertised from a new non-resolvable private address. In the background iOS reports a known peripheral only once while it scans, so every window has to look like a new device to wake the student app.
- **No flags:** a non-connectable broadcaster does not need them, and with them the UUID and the 8 bytes do not fit into 31 bytes.
- **Company `0xFFFF`:** the Bluetooth SIG reserves it for internal use and testing. A production device needs a company identifier of its own.
- **Mobile Master:**
  - Android advertises the same layout (`apps/mobile/src/lib/ble/layout.ts`).
  - iOS can advertise only UUIDs (the fixed UUID and the token UUID), and it places them itself. A student iPhone in the background may therefore miss an iPhone Mobile Master's token.
- **Why not the candidates of 24 Oct:**
  - A rotating service UUID alone cannot be filtered in the background.
  - Service data in the scan response is lost to passive scans.
  - Android's `ScanFilter.setServiceUuid` does not match a service-data UUID.
- **Measured on Android (Samsung SM-S731B, 25 Oct), with the test firmware:**
  - Evidence was `ACCEPTED` 2–25 s after a window opened, including with the screen off and with the app never opened (an alarm starts a foreground service; see `apps/mobile`).
  - Samsung downgrades a screen-off scan after about 90 s, so the app restarts it every 60 s.
- **iOS:** to be measured with this layout.

**First scan test, 24 Oct 2026** (ESP32-S3-Zero, `firmware/`, legacy non-connectable scannable advertising every 250 ms):

- The test firmware sends both candidates at once:
  - Advertising data: flags, the token as a complete 128-bit service UUID (text form = token hex as 8-4-4-4-12, bytes reversed on air), local name `PV`.
  - Scan response: service data under the fixed PRUVISION UUID `0aee33cd-f46f-4fab-9f40-77fd713135c2`, carrying the first 8 bytes of the token.
- **Android (nRF Connect):** both candidates are received and match the test vectors. At +20 dBm the RSSI is −60 to −80 dBm inside one room with no dropouts. The signal drops behind a wall, which suits room-level attendance. Final TX power follows `txPowerDbm`.
- **iOS: not tested yet.** iOS background scanning needs a known service UUID, so it may favour the fixed-UUID candidate. Test this before choosing.

When `qrEnabled` is true, show the QR payload of the current window on the display (UC-04, SCN-05).

### 3.3 `config/desired` (backend → device) and `config/reported` (device → backend)

```json
{ "configVersion": 2, "txPowerDbm": 4, "advIntervalMs": 250, "displayMode": "STANDARD", "locale": "TR" }
```

- Value ranges: `txPowerDbm` −24…20, `advIntervalMs` 100…10240, `displayMode` `STANDARD` | `MINIMAL`, `locale` `TR` | `EN`.
- After applying a configuration, send `config/reported` `{ "configVersion": 2 }`. The panel shows the change as pending until then.

### 3.4 `status` (device → backend)

Send it on every state change and every 60 s:

```json
{ "state": "BROADCASTING", "firmwareVersion": "1.0.0", "configVersion": 2,
  "scheduleVersion": 1793944800, "timeSource": "SNTP" }
```

- `state` is one of Fig. 12: `PROVISIONING`, `CONNECTING`, `CONFIG_SYNC`, `READY`, `BROADCASTING`, `OFFLINE_OPERATION`, `SAFE_HOLD`. Unknown values are ignored.
- `timeSource` is `SNTP`, `RTC` or `NONE`.
- Every status updates "last contact". A device silent for longer than the institution's limit (default 15 min) raises a `DEVICE_OFFLINE` alert.
- `SAFE_HOLD` opens a `SAFE_HOLD` alert. Any later status with another state closes it (SCN-08).

### 3.5 `cmd` (backend → device) and `cmd/ack` (device → backend)

```json
{ "cmdId": "0193…", "type": "RESYNC" }
```

- `type`: `RESYNC` (re-check time, re-read the retained messages, send a status), `REBOOT`, `IDENTIFY`, `IDENTIFY_STOP`; `SESSION_PAUSE` / `SESSION_RESUME` / `SESSION_END` are reserved. Pauses and ends already arrive as a new schedule.
- `IDENTIFY` (W08 "Find device", end of the setup wizard): flash the display white and blink the LED at 1 Hz for 30 s, then return to the normal screen. It does not change the state or interrupt a broadcast. Answer `OK` when the flashing starts; a new `IDENTIFY` during the 30 s restarts the period. The backend only sends it while the device reports (`409 DEVICE_NOT_REPORTING` otherwise), so a reconnecting device does not flash because of an old request.
- `IDENTIFY_STOP` (W08 "Stop flashing"): end the flashing at once and return the display and LED to the current state. Answer `OK` also when nothing is flashing.
- Answer each command with `{ "cmdId": "0193…", "result": "OK" }`, or `{ "cmdId": "…", "result": "ERROR", "error": "reason" }`.

### 3.6 `time/req` (device → backend) and `time/res` (backend → device)

- The device sends `{ "seq": 7, "deviceTs": 1793944800123 }` (ms since epoch, device clock).
- The backend answers `{ "seq": 7, "deviceTs": 1793944800123, "serverTs": 1793944800456 }` (ms).
- Use it to cross-check SNTP.
- **Time is reliable** when SNTP synchronised within the last 24 h, or the RTC was set from SNTP and the drift checked with `time/res` is under 2 s. Without reliable time, enter `SAFE_HOLD`: stop broadcasting and show *"Attendance on hold" / "Tell the instructor"* (TR *"Yoklama alınamıyor" / "Eğitmene bildirin"*; the longer sentence does not fit the round display, see `firmware/design/round-ui-spec.md` §7.1).

### 3.7 `events` (device → backend)

`{ "type": "SAFE_HOLD_ENTERED" | "SAFE_HOLD_EXITED" | "BROADCAST_STARTED" | "BROADCAST_STOPPED", "details": {…}, "ts": … }`. The backend logs these; `status` drives the state.

Button events (the recessed reset/power button, `firmware/main/button.c`), sent before the action:

| `type` | When |
|---|---|
| `BUTTON_RESTART` | Short press (< 1 s): the device restarts |
| `BUTTON_POWER_OFF` | Held 3 s and released: deep sleep until the next press; the broker's Last Will then marks it `OFFLINE` |
| `BUTTON_FACTORY_RESET` | Held 10 s and released: credentials erased, back to Provisioning (the admin decommissions it before it can enrol again) |
| `BUTTON_LOCKED` | Any press while a verification window is broadcasting: ignored, so attendance cannot be stopped from the classroom |

### 3.8 `ota` and `ota/status` (UC-18, NFR-R5)

The backend offers an update (QoS 1, not retained):

```json
{ "rolloutId": "0193…", "version": "1.2.0",
  "url": "https://api.example.edu.tr/api/v1/firmware/0193…/image?token=eyJ…",
  "sha256": "9f2c…", "signature": "MEUCIQ…" }
```

- `url` is valid for `firmwareLinkMinutes` (platform setting, default 60). Download it over HTTPS, then check the SHA-256 and verify `signature` (base64) over the image with the firmware signing key pinned in the device.
- Write the image to the inactive OTA slot (A/B), reboot into it and mark it valid only after it reconnects to the broker. A failed boot falls back to the previous slot.
- Report progress and the result on `ota/status`: `{ "rolloutId", "phase": "DOWNLOADING" | "VERIFYING" | "REBOOTING" | "DONE", "result": "SUCCEEDED" | "ROLLED_BACK" | "FAILED", "error" }`. `result` only in the last message.
- `ROLLED_BACK` or `FAILED` opens an `OTA_FAILED` alert for the institution; a later `SUCCEEDED` closes it. A late progress message never undoes a result.
- Status `firmwareVersion` must show the running version after the reboot.

### 3.9 `live` (backend → device)

The counter of the open window on the display (screen 09: "18/24"). After each accepted evidence the backend sends:

```json
{ "sessionId": "0193…", "windowIndex": 2, "present": 18, "enrolled": 24 }
```

- `present`: students with valid evidence in this window; `enrolled`: students enrolled in the course.
- QoS 0, not retained. Show it only while that session's window is open. Until the first message of a window, show `0/enrolled` from the schedule (`enrolled` per session).
- Only for `PHYSICAL` sessions, to the device in the session's room.

## 4. Offline Operation and Safe Hold (Fig. 12, NFR-R4)

| Condition | Device behaviour |
|---|---|
| Broker unreachable, schedule valid (`validUntil` in the future), time reliable | **OFFLINE_OPERATION**: keep broadcasting from the schedule; reconnect with back-off |
| Time not reliable (power cut without RTC, no network) | **SAFE_HOLD**: no broadcasting, message on the display |
| Network and time back | Reconnect, receive the retained messages, `RESYNC` behaviour, back to READY/BROADCASTING; the backend closes the alerts |

## 5. Development setup

```bash
# apps/api
pnpm tsx scripts/create-dev-device-ca.ts >> .env    # device CA (once)
pnpm tsx scripts/create-dev-broker-certs.ts 192.168.1.20   # broker cert; add the LAN IP the ESP32 uses
# .env: MQTT_URL=mqtt://localhost:1883, MQTT_USERNAME=pruvision-api, MQTT_PASSWORD=pruvision-dev
docker compose up -d mosquitto                      # repo root
```

`MQTT_PUBLIC_HOST=localhost` hands devices the laptop's current LAN address, and `make up` keeps the broker certificate in step with it. A device gets its network and `{API}` over USB from the panel (§1.1); `CONFIG_PV_WIFI_*` and `CONFIG_PV_API_URL` in `sdkconfig.local` are only the defaults until then.

The Mosquitto setup has not been run in this environment yet (no Docker there). Report any start-up error.
