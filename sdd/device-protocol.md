# PRUVISION Physical Master Protocol

| | |
|---|---|
| Status | Draft 1, 24 Oct 2026 (input for SDD and WP5 firmware) |
| Audience | ESP32-C3 firmware (ESP-IDF) |
| Implemented by | `apps/api` (devices module): provisioning endpoints, MQTT handler, schedule builder |
| Related | `sdd/api-design.md` §7.1, §7.5, §8; RAD Fig. 12 (device states) |

Everything below is what the backend implements and tests today (`test/devices.e2e-spec.ts`, `test/devices-mqtt.e2e-spec.ts`). Items marked **open** depend on the BLE feasibility results (WP3) or later work.

## 1. Provisioning (UC-14, SCN-07)

Wi-Fi credentials are given locally (ESP-IDF provisioning, outside this protocol). Then:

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

**Open (WP3): on-air encoding.**

- The student app submits the token as hex, either all 16 bytes or the first 8. The backend accepts both.
- Candidate encodings:
  - **Service data** under a fixed PRUVISION 16-bit or 128-bit service UUID.
  - **A rotating 128-bit service UUID** equal to the 16-byte token. Needed if Mobile Master on iOS must match, because iOS cannot advertise service data.
- Pick one after the scanning tests on iOS and Android, then update this section.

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

Then set `MQTT_PUBLIC_HOST` to the address the ESP32 can reach. Point the firmware's `{API}` at `http://<laptop-ip>:3000`.

The Mosquitto setup has not been run in this environment yet (no Docker there). Report any start-up error.
