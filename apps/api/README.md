# PRUVISION API

NestJS backend of PRUVISION, the BLE-based, periodic-evidence attendance system. The design is in [`sdd/api-design.md`](../../sdd/api-design.md); requirements come from the RAD (`rad/RAD_22COMP1035.pdf`).

**State: 26 Dec 2026.** Every module of the design is implemented, including the `sis` connection to EduMetrics.

| Metric | Value |
|---|---|
| REST operations | 160 |
| Paths | 131 |
| Migrations | 9 |
| Unit tests | 97 |
| E2E tests | 84 |

All tests pass. The e2e tests run against a real PostgreSQL.

## Run locally

```bash
docker compose up -d          # repo root: PostgreSQL 17 (+ pruvision_test), Redis
cd apps/api
cp .env.example .env
pnpm tsx scripts/create-dev-device-ca.ts >> .env   # device CA, needed for device registration
pnpm prisma:migrate           # or: pnpm prisma migrate deploy
pnpm prisma:seed              # RAD scenario people; password for all: Pruvision2026
pnpm start:dev                # http://localhost:3000, Swagger UI at /api/docs
```

Seed accounts:

| E-mail | Role |
|---|---|
| `ayse@demo.edu.tr` | Institution Admin |
| `kaya@demo.edu.tr` | Instructor, member of two institutions |
| `aydin@demo.edu.tr` | Instructor |
| `elif@ogr.demo.edu.tr`, `can@…`, `zeynep@…`, `mert@…` | Students |
| `superadmin@pruvision.local` | Superadmin |
| `sysadmin@pruvision.local` | System Admin |

The seed does not create sessions. To create them, call `POST /api/v1/terms/{id}/session-generation` as Ayşe.

## Checks

```bash
pnpm check                    # typecheck + oxlint + module boundaries + unit tests
DATABASE_URL=postgresql://…/pruvision_test pnpm test:e2e
```

- E2E tests use a separate database.
- Background loops are switched off (`OUTBOX_POLL_MS=0`, `SESSION_CLOCK_MS=0`, `DEVICE_PRESENCE_MS=0`, `RETENTION_MS=0`).
- Tests move time with `TestClock`.

## Architecture in one page

- **Modular monolith.** Each module follows `controller → service → repository`.
  - Features with rich rules add a framework-free `domain/` folder: session lifecycle, attendance rule engine, evidence verifiers, policy rules, identity rules, device rules.
  - The session aggregate is saved through a repository port.
- **Module boundaries.** Modules talk only through their `index.ts` (facades such as `SchedulingFacade`, `PolicyCatalog`, `MemberDirectory`) and through outbox events. `dependency-cruiser` enforces this in `pnpm check`.
- **Tenant isolation.** The tenant comes from the access token (`TenantContext`). Every repository method takes `institutionId`.
- **Errors.** Services throw `DomainError`; the API answers with RFC 9457 problem details.
- **Writes.** Writes that belong together run in one `@Transactional()` method, including audit entries and outbox events.

## Modules

| Module | Covers |
|---|---|
| `identity` | Login + 5-try lockout, institution/platform selection, rotating refresh tokens with reuse detection, student phone binding (NFR-S2), invitations (institution and platform), password reset, user/role admin with last-admin guard, integration API keys, `MemberImport` and `PlatformStaff` facades (UC-01, UC-11, UC-13, UC-19) |
| `institution` | `InstitutionDirectory`, `GET /institution`, settings (time zone, retention, device alert limit), `InstitutionAdministration` for the platform (UC-17, UC-19) |
| `policy` | Versioned institution default + course policies, limits, snapshots, `If-Match` (UC-08, UC-16) |
| `scheduling` | Terms, holidays, rooms, courses, instructors, enrolments, timetable with conflict check, term session generation (time zones), session lifecycle, Mobile Master plan, QR code, session clock, `CatalogImport` facade (UC-02, UC-06, UC-07, UC-12) |
| `attendance` | Evidence intake (BLE/QR verifiers, clock-skew correction, offline sync, idempotency), rule engine, record state machine (Fig. 11), review single/bulk, live counts, student views, statistics and retention facades (UC-03–UC-05, UC-09) |
| `devices` | Provisioning with CSR signing, registry, config versions, resync, reboot, identify, command history, decommission, telemetry, presence monitor, alerts (incl. `OTA_FAILED`), device schedule, **MQTT 3.1.1 transport** (UC-14, UC-15, SCN-07/08; contract in `sdd/device-protocol.md`) |
| `notifications` | In-app notifications (S07), content-free FCM push, SMTP mail; TR/EN texts |
| `reporting` | Course report (UC-10), institution report (UC-17), W02 dashboard, CSV/PDF exports in the background, daily retention job (delete evidence, anonymise records, postpone open reviews) |
| `import` | CSV/XLSX upload, proposed column mapping (TR/EN headers), validation against institution data, commit, `skipped-rows.csv`, JSON imports with an `X-Api-Key` (UC-13, SCN-06, NFR-E1) |
| `platform` | Institutions (create with first admin, rename, suspend, reactivate), platform staff, platform settings, health, fleet, signed firmware releases, OTA roll-outs with signed download links, platform audit log (UC-18, UC-19) |
| `audit` | Append-only audit log written in the same transaction; `GET /audit-log` and `/platform/audit-log` |
| `sis` | Connection to a student information system (first: EduMetrics, [`sdd/sis-integration.md`](../../sdd/sis-integration.md)): catalogue synchronisation (courses, instructors, students, enrolments) daily and on demand with a mass-removal guard, section merge/assign, attendance snapshots pushed per session with revision, back-off and manual retry |
| shared | Outbox + relay, `SecretBox` (AES-GCM), window/QR tokens, auth guards, pagination, problem details, file storage (`FILES_DIR`), CSV writer |

## Open work

0. `sis`: the catalogue sync ran against the live EduMetrics (MySQL) on 26 Dec 2026, and a real session (`CSE2222-01`, Physical Master, no evidence) was delivered there 30 s after it ended, with both students `UNDER_REVIEW`. Not seen live: a later review changing a delivered session, and the two pages in a browser.
1. Run the Mosquitto setup in `compose.yaml` against a real ESP32 (not run yet: Docker was off).
2. BLE on-air encoding (WP3 feasibility), see `sdd/device-protocol.md`.
3. Localised error titles (TR/EN), BullMQ when Redis is introduced, row locking for several relay instances, object storage instead of a local directory.
