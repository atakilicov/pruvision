# Brief: PRUVISION mobile app (students and instructors)

You are building `apps/mobile`: one React Native app for **students** (screens S01–S07) and **instructors** (I01–I08), with the shared screens M01–M03. The backend and the web panel already exist and are tested; do not change the API without a reason. Write code, comments and docs in English.

## Read first

- `CLAUDE.md`: repo conventions and the system summary.
- `ui/PRUVISION_UI_22COMP1035.pdf` and `ui/build.py`: the approved mock-ups. Follow them; visual language is iOS (grouped lists, large titles, system colours).
- `sdd/api-design.md`:
  - §5.1 tokens and phone binding;
  - §6 the endpoints;
  - §7.1–7.3 tokens, evidence, the session lifecycle.
- `sdd/device-protocol.md` §3.2: the BLE tokens, test vectors and the open on-air encoding question.
- `packages/contracts`: generated API types. Call the API with `openapi-fetch`, as `apps/web/src/lib/api` does.

## Stack (decided)

- **Expo SDK 58** (React Native 0.88, New Architecture only), TypeScript, Expo Router.
- **Development builds**: no BLE library runs in Expo Go.
- **Scanning:** `react-native-ble-manager` (12.x, maintained, New Architecture). Always scan with a filter (service UUID).
- **Advertising (Mobile Master):** no maintained cross-platform library exists. Write a small **Expo Module** (`modules/ble-advertiser`):
  - iOS: Swift, `CBPeripheralManager`.
  - Android: Kotlin, `BluetoothLeAdvertiser`, run inside a `connectedDevice` foreground service.
- **Storage:**
  - Tokens and the installation ID in `expo-secure-store`, with `…THIS_DEVICE_ONLY`.
  - The offline evidence queue in `expo-sqlite`.
- **Push:** the raw FCM/APNs device token from `expo-notifications`, registered with `PUT /me/push-token`. Notifications carry no content; the app fetches it from `/me/notifications`.
- Add the app to the pnpm workspace and keep `pnpm contracts` as the single source of API types.

## Platform constraints (verified 24 Oct 2026; design around them)

- **iOS can advertise only a local name and service UUIDs**, not service data.
  - An iPhone Mobile Master therefore carries the token as a **rotating 128-bit service UUID**.
  - It works only **in the foreground with the screen on** (keep it awake during a session).
  - In the background the UUID goes to an "overflow area" that other phones cannot read.
- **iOS background scanning** works only for a **fixed, known service UUID**. Results are coalesced and slower, and an app the user force-quits is never relaunched. Plan for the student app being **open during windows on iOS** until a device test proves otherwise; show a clear hint.
- **Android:**
  - Permissions: `BLUETOOTH_SCAN` (with `neverForLocation`), `BLUETOOTH_ADVERTISE`, `BLUETOOTH_CONNECT`; location permission on Android ≤ 11.
  - At most 5 scan starts per 30 s.
  - Long scans are downgraded after about 10 min.
  - Unfiltered scans stop with the screen off.
  - A legacy advertisement holds 31 bytes, so service data carries the **8-byte token prefix**. The backend accepts 8 or 16 bytes.

## Step 1: BLE spike (before any screen)

This is a throw-away dev-build screen. The current ESP32 (see `firmware/`) broadcasts both candidates:

- advertising data: the token as a rotating 128-bit service UUID;
- scan response: service data under the fixed UUID `0aee33cd-f46f-4fab-9f40-77fd713135c2`, carrying the first 8 token bytes.

Measure on one iPhone and one Android:

1. Foreground and background reception of each candidate.
2. Whether iOS delivers the scan response, and whether changed data on the same device is reported again.
3. Phone-to-phone: the iPhone advertising a rotating UUID read by Android and by another iPhone.
4. Android advertising 128-bit service data.

Write the results and the chosen encoding into `sdd/device-protocol.md` §3.2. Ask the user before choosing if the results are mixed.

## Step 2 onwards: features in this order

1. **Auth (M01–M03).**
   - `POST /auth/login` with `installationId` (a UUID generated once, kept in SecureStore) and `platform`.
   - Handle `selectionToken` with `select-context`, and `409 DEVICE_BINDING_CONFLICT` with a re-login using `rebindDevice: true`.
   - Rotate the refresh token, and switch institution with `switch-context`.
   - M02: permission onboarding (Bluetooth, notifications), with plain explanations.
2. **Student.**
   - S01/S02: `GET /me/schedule`.
   - S03: live window status.
   - Evidence capture:
     - Scan during windows, match tokens to the schedule's sessions, and queue each observation with `eventId`, `observedAt` and `rssi`.
     - Send in batches to `POST /me/evidence` with `clientSentAt`.
     - Drop items on `ACCEPTED`, `DUPLICATE`, `EXCLUDED` and `REJECTED`; retry only on network errors or 5xx (NFR-R2/R3, 24 h horizon).
   - S04: QR (`pvq1.` payloads) when additional evidence is enabled.
   - S05/S06: `/me/attendance` and the record detail.
   - S07: notifications.
3. **Instructor.**
   - I01: today's sessions.
   - I02: start, pause, resume and end with `If-Match`.
   - I03 Mobile Master:
     - `GET /sessions/{id}/plan` returns the window tokens;
     - advertise the token of the current window, switch tokens on time, keep the screen awake on iOS.
   - I04: `/sessions/{id}/live` and the summary.
   - I05/I06: `/review-queue`, `POST /records/{id}/reviews`, `/reviews/bulk`.
   - I07: course policy.
   - I08: `/reports/courses/{id}` and exports.

## Rules

- **Never mark a student absent in the app.** Missing evidence means `REVIEW_REQUIRED`; only a review decides.
- Token logic stays identical to `apps/api/src/shared/identifiers`. Unit-test it against the test vectors in device-protocol §3.2.
- **No location data leaves the phone.** Send only the token, the time and the RSSI (NFR-L2).
- iOS has no Bluetooth in the simulator. BLE is tested on real phones; everything else gets Jest tests.
- Ask the user before adding a backend endpoint. If one is needed, follow the API's module rules and add e2e tests.

## Done for each step

- Typecheck, lint and tests pass.
- The screens match the mock-ups.
- The step is tried on a real iPhone and a real Android phone where BLE is involved.
- `CLAUDE.md` gets a short "Mobile app" section with commands and decisions.
