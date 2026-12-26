# PRUVISION Backend Architecture and API Design

| | |
|---|---|
| Status | Draft 1 (input for SDD, WP4 Task 4.1–4.3; SDD due 30 Oct 2026) |
| Date | 22 Oct 2026 |
| Inputs | RAD_22COMP1035 (FR-01–FR-16, UC-01–UC-19, SCN-01–SCN-08, NFR-*), analysis models Fig. 6–12, UI mock-ups M/S/I/W/P/D |
| Scope | NestJS backend: module decomposition, layering rules, REST API, MQTT device interface, background jobs, data ownership |

Identifiers in brackets (e.g. `[AD-03]`) are design decisions; RAD identifiers (FR, UC, NFR, SCN) show where a decision comes from.

---

## 1. Architectural decisions

| ID | Decision | Rationale (RAD source) |
|---|---|---|
| AD-01 | **Modular monolith** in NestJS: one deployable, strictly separated modules. | Single-server pilot (NFR-K2), solo project with 39 h backend budget (WP6), module separation required by NFR-M2. Modules can be extracted later because they only talk through public APIs and events. |
| AD-02 | **Layered NestJS modules** (`controller → service → repository`), with a framework-free `domain/` layer and repository ports **only** in modules with rich rules (§2). | Rule engine and state machines (Fig. 11–12) must be testable without NestJS, Prisma or MQTT; CRUD features stay simple. |
| AD-03 | **PostgreSQL** via Prisma ORM. | RAD requires a relational DB with Prisma (NFR-I1); PostgreSQL gives row-level security as an optional second tenant barrier (NFR-S4). |
| AD-04 | **Redis + BullMQ** (`@nestjs/bullmq`) for background jobs. | Session evaluation (NFR-P2), import validation, exports, retention, device presence checks and OTA roll-outs must run outside the request path. |
| AD-05 | **Transactional outbox** for domain events. | Events such as `SessionEnded` trigger evaluation; they must not be lost if the process stops between the DB commit and the job enqueue. |
| AD-06 | **Mosquitto 2.x** MQTT broker with **mutual TLS**: one X.509 client certificate per device, `use_identity_as_username`, pattern ACLs on the device ID. | NFR-S3 (TLS, device-specific credentials), NFR-E2. No dynamic broker configuration is needed when a device is added. |
| AD-07 | **JSON REST, URI versioned** (`/api/v1`), OpenAPI 3.1 generated from code (`@nestjs/swagger`); client types generated with `openapi-typescript`. | NFR-I3. One contract for the Next.js panel and the React Native app. |
| AD-08 | **Tenant from the token, never from the URL.** Every tenant request carries `tid` in the access token; repositories require a `TenantContext`. | NFR-S4, FR-01. Removes a whole class of cross-tenant bugs (SC6). |
| AD-09 | **Platform roles are a separate token scope** (no `tid`). | System Admin must not reach attendance content (UC-18, FR-16). Tenant endpoints reject tokens without `tid`. |
| AD-10 | **Identifiers are derived, not stored**: `token = HMAC-SHA256(sessionSecret, "PV1" ‖ purpose ‖ windowIndex)`. | Fig. 8 shows `deriveIdentifier(sessionId, windowId)` on the device; Offline Operation (NFR-R4) needs local derivation; NFR-S1 forbids personal data in identifiers. |
| AD-11 | **Evidence sources are strategies** behind one `EvidenceVerifier` port; the rule engine only counts verified windows. | NFR-M2: add sources without changing the rule engine (BLE, QR now; NFC later). |
| AD-12 | **Monorepo** (pnpm workspaces): `apps/api`, `apps/web`, `apps/mobile`, `packages/contracts`, `firmware/`. | Shared generated contract types; one place for CI. |
| AD-13 | **Reporting reads through the source modules' facades** (`SchedulingFacade`, `AttendanceStatistics`, `MemberDirectory`, `DeviceFleet`). *Revised 24 Oct 2026:* SQL views were the first plan. | Grouped counts per session, course and student are enough for UC-10/UC-17; facades keep every table owned by one module, are type-checked, and need no view migrations. Views stay an option if measurements show slow reports. |
| AD-14 | **Foreign keys only inside a module.** A reference to another module's entity is a plain UUID column; the owning module's API validates it, and referenced entities are archived, never hard-deleted. | Modules stay independent at the schema level; no Prisma relation crosses a module boundary. |
| AD-15 | **Toolchain:** NestJS 12 (ESM), TypeScript 6, Prisma 7 with the `pg` driver adapter and a multi-file schema, Vitest, oxlint, dependency-cruiser. | Current stable releases on 22 Oct 2026; the NestJS 12 CLI generates ESM + Vitest + oxlint by default. |

---

## 2. Module structure and layering rules

### 2.1 Layers inside a module

A **module** is a bounded context from §3 (e.g. `scheduling`). Inside it, each **feature** (rooms, courses, sessions …) has the usual NestJS controller → service → repository layers. Features with rich business rules additionally get a framework-free `domain/` folder and a repository **port**.

```
src/
  config/                        Environment validation
  shared/                        Shared kernel (§2.4), no business logic
  health/                        Liveness / readiness
  modules/
    scheduling/
      rooms/                     ← simple feature (CRUD)
        dto/                     create-room.dto.ts, list-rooms.query.ts,
                                 room.response.ts
        rooms.controller.ts      HTTP only: routes, guards, DTO mapping
        rooms.service.ts         Business rules, tenant scope, DomainError
        rooms.repository.ts      Prisma queries; every method takes institutionId
      sessions/                  ← rich feature (state machine)
        domain/                  attendance-session.ts, window-plan.ts …
                                 plain TypeScript, unit tested without Nest
        dto/
        infrastructure/
          session.repository.ts          port (abstract class)
          session.prisma-repository.ts   adapter
          session.mapper.ts              Prisma row <-> domain object
        sessions.controller.ts
        sessions.service.ts      Loads aggregate, calls domain, saves, emits events
      scheduling.module.ts
      index.ts                   Public API of the module
```

| Layer | Responsibility | May depend on |
|---|---|---|
| Controller | Routes, `@Roles`, `ParseUUIDPipe`, mapping results to response DTOs | service, DTOs, shared/auth |
| DTO | Request validation (`class-validator`), response shapes (OpenAPI) | — |
| Service | Use cases: tenant scope, ownership checks (e.g. instructor assigned to course), transactions, `DomainError`, events | repository (or port), domain, other modules' `index.ts`, shared |
| Domain (rich features only) | Entities, value objects, state machines, rule engine; pure functions | shared/errors, shared/time |
| Repository / adapter | Prisma queries and mapping | Prisma client |

Rules:

1. Services **never throw HTTP exceptions**. They throw `DomainError(kind, code, message)`; the global `ProblemDetailsFilter` maps the kind to a status (`UNAUTHENTICATED` 401, `NOT_FOUND` 404, `CONFLICT` 409, `INVALID` 422, `FORBIDDEN` 403, `PRECONDITION_FAILED` 412, `UNAVAILABLE` 503).
2. Every repository method takes `institutionId` explicitly. The service reads it from `TenantContext`, never from the request.
3. Simple features may use Prisma model types in the service. Controllers return response DTOs and never expose Prisma objects directly.
4. Rich features (`sessions`, attendance `records`/`evidence`, `policy`, `devices`, `identity`) keep their rules in `domain/`; the service only orchestrates. A repository **port** is added only where a domain aggregate is loaded and saved as a whole (sessions, records); rule functions such as identity's lockout or phone binding need no port.
5. A repository that needs a feature-specific error (e.g. unique name) uses the shared helpers (`isUniqueViolation`); the service turns it into a `DomainError`.
6. Several writes that must succeed together (change + audit entry + revocations) run in one service method marked `@Transactional()` (`@nestjs-cls/transactional`). Repositories reach the database through `Database.client`, which is the open transaction when there is one. E-mails are sent only after the transaction has committed.

### 2.2 Cross-module communication

1. **Synchronous queries** go through a facade exported from the other module's `index.ts` (e.g. `SessionContextQuery`). The caller depends on the interface; the owning module provides the implementation.
2. **State changes in other modules** happen through **domain events** (outbox → event handlers / queues), not through direct calls. Example: `scheduling` emits `SessionEnded`; `attendance` reacts by enqueueing evaluation.
3. A module **never** reads or writes another module's tables, `reporting` included (`[AD-13]`). Writes on behalf of another module go through that module's facade too (e.g. `import` → `MemberImport`, `CatalogImport`).
4. Module dependencies form a DAG (§3.2). A cycle is resolved with an event, never with `forwardRef`.

### 2.3 Enforcement

`pnpm depcheck` (dependency-cruiser, `apps/api/.dependency-cruiser.cjs`) fails the build when:

| Rule | Meaning |
|---|---|
| `module-public-api-only` | `modules/A/**` imports from `modules/B/` only through `modules/B/index.ts` |
| `shared-is-module-agnostic` | `shared/` never imports a business module |
| `domain-is-pure` | `domain/` never imports `@nestjs/*`, `@prisma/*`, `bullmq`, `mqtt`, `express`, `class-validator`, generated Prisma code, infrastructure, controllers, services, repositories or modules |
| `no-prisma-in-http-layer` | controllers and request DTOs never import the Prisma client or `PrismaService` |
| `no-circular` | no import cycles |

Tests:

- Unit tests (`*.spec.ts`, Vitest) cover services with fake repositories and domain code without NestJS.
- E2E tests (`test/*.e2e-spec.ts`) boot the whole application against a real PostgreSQL **test database** (`pruvision_test`, created by `infra/postgres-init.sql`) and include cross-tenant access attempts (SC6). Background loops are off (`*_MS=0`); tests drive time with a `TestClock` and call `OutboxRelay.drain()`, `SessionClock.tick()` and `PresenceMonitor.tick()`.

### 2.4 Shared kernel (`src/shared`)

Kept deliberately small and free of business rules:

| Folder | Content |
|---|---|
| `auth/` | `JwtAuthGuard`, `RolesGuard`, `@Public`, `@Roles`, `@PlatformRoles`, `@CurrentUser`, role constants, token claims |
| `errors/` | `DomainError` |
| `http/` | `ProblemDetailsFilter`, validation pipe with field errors |
| `pagination/` | `CursorPageQuery`, `CursorPage`, `toCursorPage` |
| `prisma/` | `PrismaService` (driver adapter), Prisma error helpers |
| `tenancy/` | `TenantContext` (request-scoped via `nestjs-cls`) |
| `time/` | `Clock` |
| later | outbox publisher, `deriveWindowToken` (§7.1) |

---

## 3. Module map

### 3.1 Modules

The six modules required by NFR-M2 are kept; five supporting modules are added for responsibilities the RAD names but NFR-M2 does not place.

| # | Module | Responsibility | Analysis classes / UCs |
|---|---|---|---|
| 1 | `institution` | Tenants (institutions), lifecycle (active/suspended), institution settings (locale, retention, device alert limit). | Institution · UC-17 (settings), UC-19 |
| 2 | `identity` | Accounts, credentials, login/lockout, tokens, password reset, invitations, **memberships and roles**, platform roles, student phone binding, integration API keys. | UserAccount, InstitutionalMembership · UC-01, UC-11, UC-19 (admins) · NFR-S2 |
| 3 | `policy` | Institution default policy, course policy versions, instructor limits, policy snapshots. | AttendancePolicy · UC-08, UC-16 |
| 4 | `scheduling` | Terms, calendar exceptions, rooms, courses, instructor assignment, enrolments, timetable slots, conflict checks, session generation, **session lifecycle**, verification-window plan, session secrets. | Course, Room, Enrollment, AttendanceSession, VerificationWindow · UC-02, UC-06, UC-07, UC-12 |
| 5 | `attendance` | Evidence intake and verification (BLE/QR/NFC strategies), attendance records, rule engine, review workflow. | AttendanceRecord, AttendanceEvidence, AttendanceReview · UC-03, UC-04, UC-05, UC-09 |
| 6 | `devices` | Physical Master registry, provisioning and certificates, MQTT gateway, desired/reported config, presence monitor and alerts, device commands. | PhysicalMaster · UC-14, UC-15 · NFR-E2 |
| 7 | `reporting` | Course and institution reports, CSV/PDF exports, retention runs, dashboards. | UC-10, UC-17 · NFR-E4 |
| 8 | `import` | Upload, column mapping, row validation, commit, external JSON import. | DataImportJob · UC-13 · NFR-E1 |
| 9 | `platform` | Firmware releases, OTA roll-outs, fleet and service health. | UC-18 |
| 10 | `audit` | Append-only audit log (tenant and platform). | NFR-S5 |
| 11 | `notifications` | In-app notification list, push (FCM) and e-mail delivery. | S07 · UC-03, UC-07, UC-09, UC-11, UC-15 |
| 12 | `sis` | Connections to student information systems (first: EduMetrics): catalogue sync, section links, attendance push. See `sdd/sis-integration.md`. | UC-13 (extended) · NFR-E1 |

`AttendanceSession` is owned by `scheduling` because it is a planned occurrence with a lifecycle; `attendance` only consumes its context. Putting `policy` in its own module breaks the cycle `scheduling → attendance → scheduling` (scheduling needs the policy snapshot at session start; attendance needs the session context).

### 3.2 Dependency graph (synchronous dependencies only)

```mermaid
graph BT
  identity --> institution
  policy --> institution
  scheduling --> identity
  scheduling --> policy
  attendance --> scheduling
  attendance --> identity
  devices --> scheduling
  devices --> institution
  import --> identity
  import --> scheduling
  reporting --> scheduling
  reporting --> attendance
  platform --> devices
  sis --> identity
  sis --> scheduling
  sis --> attendance
```

`audit` and `notifications` are leaf services: every module may call the `AuditWriter` port, and `notifications` reacts to events only. Reverse-direction effects use events, e.g. `institution` → `InstitutionCreated` → `identity` invites the first admin; `InstitutionSuspended` → `identity` revokes refresh tokens.

---

## 4. From the analysis model to the design

The RAD models are analysis models; the following refinements are made for the design. The RAD itself is not changed.

| Analysis element | Design | Reason |
|---|---|---|
| `InstitutionalMembership.role : InstitutionRole` | `Membership.roles : Set<InstitutionRole>` | An instructor can also be an Institution Admin; UC-01 says "roles" in the token. |
| Platform roles (System Admin, Superadmin) | `PlatformRoleAssignment` in `identity`, enum `PlatformRole { SYSTEM_ADMIN, SUPERADMIN }` | Not part of `InstitutionRole` (no tenant). |
| `SessionState { SCHEDULED, ACTIVE, PAUSED, ENDED }` | adds `CANCELLED` | UC-07 cancels sessions (public holiday). |
| `AttendanceMaster` (abstract) → `PhysicalMaster`, `MobileMaster` | `AttendanceSession.masterType { PHYSICAL, MOBILE }`; `PhysicalMaster` is an entity in `devices`; Mobile Master is the session's `operatorMembershipId` + bound phone, **not** a stored entity | Both still share one evaluation path (RAD decision iv); only the physical device needs its own lifecycle (Fig. 12). |
| `VerificationWindow.beaconMinor : Integer` | `windowIndex` + session-level `identifierSecret`; broadcast token derived per window (`[AD-10]`) | NFR-S1: identifiers must not be predictable or reusable; a stored 16-bit number is neither. |
| `AttendancePolicy` linked to session as snapshot | `PolicyVersion` in `policy`; the snapshot is copied **by value** into `AttendanceSession.policySnapshot` at start | RAD decision (iii): later changes never alter past results. |
| `DataImportJob` for SIS data | `sis` module: `SisConnection`, `SisSyncRun`, `SisSectionLink`, `SisEnrolment`; the file/JSON import stays add-only | A sync must also withdraw students and replace instructors, which an import never does (§7.6). Scope extension beyond RAD §1; see `sdd/sis-integration.md`. |
| Fig. 11: only `REVIEW_REQUIRED` gets a manual decision | Adds a **manual mark** (`POST /records/{id}/marks`, I09): from any status after the start, the instructor sets `MANUALLY_APPROVED` (present) or `REJECTED` (absent) with a reason; evaluations never change it afterwards | Instructor feedback (2 Dec 2026): a student present without a working phone, or a phone in class without its student, must be correctable during the lecture, not only after the review queue. Audited as `ATTENDANCE_MARKED`; the rule engine itself still never decides "absent" (NFR-R1). |
| UC-07: room and mode change only before the start | Also while `ACTIVE`/`PAUSED`: the lecture moves to another room, or the instructor's phone takes over from a failing Physical Master (and back). Windows and tokens stay; the phone switching to `MOBILE` becomes the operator | Instructor feedback (2 Dec 2026); interruption handling (RAD differentiation). |
| UC-15 is admin-only | `GET /sessions/{id}/device` + `POST /sessions/{id}/device/commands/{resync|identify|reboot}` for the session's instructor (I10) | The instructor stands next to the device; waiting for an admin loses the lecture. Only for a session not yet over, only the device in its room. |
| Not in analysis model | `Term`, `CalendarException`, `TimetableSlot`, `SessionPause`, `StudentDeviceBinding`, `AuditEntry`, `Notification`, `DeviceAlert`, `DeviceCommand`, `FirmwareRelease`, `ReportExport`, `RetentionRun`, `OutboxEvent` | Needed by UC-07, UC-12, UC-15, UC-17, UC-18, NFR-S2, NFR-S5. |

Enumerations left open in the RAD are fixed as:

- `InstitutionStatus { ACTIVE, SUSPENDED }`
- `ImportSource { CSV_FILE, XLSX_FILE, API_JSON }`
- `ImportStatus { UPLOADED, MAPPING_PROPOSED, VALIDATING, VALIDATED, COMMITTING, COMMITTED, FAILED, CANCELLED }`
- `MasterState { PROVISIONING, CONNECTING, CONFIG_SYNC, READY, BROADCASTING, OFFLINE_OPERATION, SAFE_HOLD, DECOMMISSIONED }` (Fig. 12 + decommission)
- `EvidenceStatus { VALID, EXCLUDED, REJECTED }` (Fig. 9)

---

## 5. API conventions

| Topic | Convention |
|---|---|
| Base path | `/api/v1`. Breaking changes → `/api/v2`. |
| Format | JSON, `camelCase`; timestamps ISO-8601 UTC with `Z`; IDs are UUIDv7 strings. |
| Actions | State transitions are sub-resources with `POST`: `POST /sessions/{id}/start`. |
| Pagination | Cursor based: `?limit=50&cursor=…` → `{ "items": [...], "nextCursor": "…" | null }`. Max `limit` 200. |
| Filtering / sorting | Explicit query parameters (`status`, `courseId`, `from`, `to`); `sort=-startsAt`. |
| Errors | RFC 9457 `application/problem+json`: `{ type, title, status, code, detail, errors[], traceId }`. `code` is stable (e.g. `SESSION_INVALID_STATE`); `title` is localised from `Accept-Language` (`tr`, `en`; NFR-U4). |
| Validation errors | `400` with `errors: [{ field, code, message }]`. |
| Concurrency | Mutable aggregates expose `version`; `PATCH`/`PUT`/review requests send `If-Match: "<version>"`; mismatch → `412`. |
| Idempotency | `Idempotency-Key` header on creating `POST`s (claims, imports, exports, invitations). Evidence uses the client `eventId` instead (NFR-R2). |
| Long operations | `202 Accepted` + resource with `status`; client polls the resource. |
| Rate limits | `@nestjs/throttler` per IP and per user; login also has the account lockout of UC-01 (5 failures → 15 min). |
| Observability | `traceId` on every response (`X-Trace-Id`, taken from `X-Request-Id` when the caller sends one); structured logs; `GET /health/live`, `GET /health/ready` (database check), both outside `/api/v1`. |
| API docs | OpenAPI at `/api/docs` (not in production), generated by the `@nestjs/swagger` compiler plugin from `*.dto.ts`, `*.query.ts` and `*.response.ts` files. |

### 5.1 Authentication and tokens

- **Access token:** JWT, HS256, 15 min. Only the API verifies tokens, so a shared secret is enough; switching to ES256 later only changes `SharedModule`. Claims:

  | Claim | Meaning |
  |---|---|
  | `sub` | `userId` |
  | `tid` | `institutionId` (absent for platform tokens) |
  | `mid` | `membershipId` |
  | `roles` | `InstitutionRole[]` in this tenant |
  | `prole` | `PlatformRole[]` (platform tokens only) |
  | `did` | bound phone ID (students on mobile) |

- **Refresh token:** opaque, stored hashed, rotated on every use, reuse detection revokes the whole family. Lifetime 30 days for mobile, 12 h for web.
- **Web panel:** the Next.js server keeps tokens in `httpOnly`, `Secure`, `SameSite=Lax` cookies; the browser never sees them.
- **Guards** run in a fixed order:
  1. `JwtAuthGuard`
  2. `TenantGuard`, which writes `TenantContext` into `nestjs-cls` and rejects suspended tenants
  3. `RolesGuard` (`@Roles(...)`)
  4. ownership checks in the use case
- **Phone binding (NFR-S2):** mobile login sends `installationId` and `platform`. A student without a binding is bound on first login. A different phone gets `409 DEVICE_BINDING_CONFLICT`. The app then repeats the login with `rebindDevice: true`: the password just entered is the re-authentication. The old binding and its sessions are revoked, and `DEVICE_BOUND`/`DEVICE_REBOUND` are audited. Instructors and web sign-ins are not bound. An admin can reset a binding (`DELETE /users/{userId}/device-binding`).
- **Token types:** every JWT has a `typ` claim. The guard accepts only `typ: "access"`, so the 5-minute selection token cannot be used as an access token.
- **Refresh rotation:** each refresh revokes the presented token (conditional update) and issues a new one in the same family. Presenting a revoked token revokes the whole family (`REFRESH_TOKEN_REUSED`). A refresh re-reads roles, membership, institution status and phone binding from the database, so role changes reach the token within one access-token lifetime.

---

## 6. REST endpoint catalogue

Roles: **S** Student, **I** Instructor, **A** Institution Admin, **SA** System Admin, **SU** Superadmin, **Pub** unauthenticated, **Dev** device bootstrap, **Int** integration API key. All paths are relative to `/api/v1`.

### 6.1 `identity`

| Method | Path | Roles | Purpose | UC / Screen |
|---|---|---|---|---|
| POST | `/auth/login` | Pub | E-mail + password (+ `installationId`, `platform` on mobile). One membership → tokens; several → `selectionToken` + institution list. | UC-01 · M01, W01 |
| POST | `/auth/select-context` | Pub (selectionToken) | `{ selectionToken, scope: INSTITUTION|PLATFORM, institutionId? }` → tokens. | UC-01 · M03 |
| POST | `/auth/switch-context` | Pub (refresh token) | `{ refreshToken, scope, institutionId? }` → tokens of another membership or the platform; the old family is revoked. | UC-01 · M03 |
| POST | `/auth/refresh` | Pub (refresh token) | Rotate tokens. | UC-01 |
| POST | `/auth/logout` | any | Revoke refresh token family. | — |
| POST | `/auth/password/forgot` | Pub | Always `202`; e-mails a reset link if the account exists. | UC-01 1a |
| POST | `/auth/password/reset` | Pub (reset token) | Set new password. | UC-01 1a |
| POST | `/auth/invitations/{token}/accept` | Pub (invite token) | Activate account / membership, set password. | UC-11 |
| GET | `/me` | any | Profile, active membership, roles, locale. | all homes |
| PATCH | `/me` | any | Locale and display preferences. | — |
| PUT | `/me/push-token` | S, I | Register FCM token. | S07 |
| GET | `/users` | A | Search/filter by role, status, text. | UC-11 · W03 |
| POST | `/users/invitations` | A | Invite user with roles; existing e-mail → new membership only (4b). | UC-11 · W03 |
| GET | `/users/{userId}` | A | User with membership and binding info. | W03 |
| PUT | `/users/{userId}/roles` | A | Replace roles; last active admin is protected (4a). | UC-11 |
| POST | `/users/{userId}/deactivate` · `/activate` | A | Membership status. | UC-11 |
| DELETE | `/users/{userId}/device-binding` | A | Reset a student's phone binding; audited. | NFR-S2 |
| GET · POST · DELETE | `/integrations/api-keys` | A | Keys with scope `import:write` for the external system. | UC-13 · NFR-E1 |

### 6.2 `institution`

| Method | Path | Roles | Purpose | UC / Screen |
|---|---|---|---|---|
| GET | `/institution` | any tenant role | Name, status, locale. | — |
| GET · PATCH | `/institution/settings` | A | Retention periods (evidence, records), device offline alert limit, default locale. | UC-15 2a, UC-17 · W10 |
| GET · POST | `/platform/institutions` | SU | List / create tenant with first admin (`firstAdmin { email, fullName }`). | UC-19 · P02 |
| GET · PATCH | `/platform/institutions/{id}` | SU | Details / rename. | UC-19 |
| POST | `/platform/institutions/{id}/suspend` · `/reactivate` | SU | Block or restore access; data kept (2a). | UC-19 |

### 6.3 `policy`

| Method | Path | Roles | Purpose | UC / Screen |
|---|---|---|---|---|
| GET | `/policies/default` | A, I | Default `rules` (`windowCount`, `requiredCount`, `toleranceMinutes`, `additionalEvidenceAllowed`), `minAttendanceRatio`, instructor `limits`, `source` (`SYSTEM` until the institution saves one, then `INSTITUTION`) and `version`. | UC-16 · W09 |
| PUT | `/policies/default` | A | New version; optional `If-Match: "<version>"`. Invalid values → `422 POLICY_INVALID` with `details.violations[]`; stale version → `412 POLICY_VERSION_MISMATCH`. Audited (`POLICY_CHANGED`). | UC-16 · W09 |
| GET | `/policies/default/versions` | A | Version history, newest first. | UC-16 |
| GET | `/courses/{courseId}/policy` | I (assigned), A | Policy in force, its `source` (`SYSTEM`/`INSTITUTION`/`COURSE`), course `version` (0 = follows default) and the `limits` instructors may use. | UC-08 · I07 |
| PUT | `/courses/{courseId}/policy` | I (assigned), A | New course version within the limits (`OUTSIDE_LIMITS` otherwise); optional `If-Match`. Applies to sessions not yet started. | UC-08 · I07 |
| DELETE | `/courses/{courseId}/policy` | I (assigned), A | Retires the course versions; the default applies again. Returns the policy now in force; `404 COURSE_POLICY_NOT_FOUND` if there was no override. | UC-08 |
| GET | `/courses/{courseId}/policy/versions` | I (assigned), A | Course version history. | UC-08 |

The `/courses/{courseId}/policy` routes are served by `scheduling`, which checks the course and the instructor assignment and then calls `PolicyCatalog` (public API of `policy`). The `policy` module stores only the course ID and so does not depend on `scheduling`.

- **Validation:**
  - Hard bounds: 1–12 windows, `1 ≤ requiredCount ≤ windowCount`, 0–30 minutes tolerance.
  - The institution default must satisfy its own instructor limits.
- **Versioning:** versions are immutable. Concurrent saves are serialised with a PostgreSQL advisory lock per scope.
- **Default:** until an institution saves its own default, the values of RAD Fig. 2 apply (4 windows, 3 required, 5 min, limits 2–8 windows and ≤ 15 min, minimum ratio 0.70).

### 6.4 `scheduling`

Catalogue and timetable:

| Method | Path | Roles | Purpose | UC / Screen |
|---|---|---|---|---|
| GET · POST · PATCH | `/terms`, `/terms/{id}` | A | Academic terms. | UC-12 · W04 |
| GET · POST | `/terms/{id}/calendar-exceptions` | A (write), I (read) | Days without classes inside the term (`DATE_OUTSIDE_TERM`, `DATE_ALREADY_EXCLUDED`). | UC-12 |
| DELETE | `/terms/{id}/calendar-exceptions/{YYYY-MM-DD}` | A | Remove a day without classes. | UC-12 |
| GET · POST · PATCH · DELETE | `/rooms`, `/rooms/{id}` | A | Rooms (name, building, capacity). | UC-12 · W04 |
| GET · POST · PATCH · DELETE | `/courses`, `/courses/{id}` | A (write), I (read own) | Courses (code, title, department, term). | UC-12 · W04 |
| PUT | `/courses/{id}/instructors` | A | `{ userIds[] }` replaces the assigned instructors; each must be an active instructor (`422 NOT_AN_INSTRUCTOR`). Audited. Instructors see and manage only assigned courses (`403 COURSE_NOT_ASSIGNED`). | UC-12 |
| GET · POST | `/courses/{id}/enrollments` | A (write), I (assigned, read) | `POST { studentUserIds[] }` enrols active students (`422 NOT_A_STUDENT` otherwise); withdrawn students are re-enrolled. | UC-12, UC-13 |
| POST | `/courses/{id}/enrollments/{studentUserId}/withdraw` | A | Withdraw. | UC-12 |
| GET · POST · PATCH · DELETE | `/courses/{id}/timetable-slots` | A (write), I (assigned, read) | Weekly slot: `dayOfWeek` (1 = Monday), `startTime`/`endTime` (`HH:mm`, institution time zone), `roomId`, `instructorUserId` (assigned to the course), `masterType`. Overlap in the same term on the same day with the same room or instructor → `409 SCHEDULE_CONFLICT` with `details.conflicts[]` (`reason: ROOM|INSTRUCTOR`, 3a). | UC-12 · W04 |
| POST | `/terms/{id}/session-generation` | A | Creates the term's sessions from the slots, skipping days without classes and lectures that have already started. Idempotent (unique `slotId + startsAt`). Synchronous: a term has at most a few thousand sessions. Returns `{ planned, created, alreadyExisting, skippedHolidays, skippedPast }`; `?dryRun=true` writes nothing. Audited. | UC-12 |

Sessions:

| Method | Path | Roles | Purpose | UC / Screen |
|---|---|---|---|---|
| GET | `/me/schedule?from&to` | S, I | Own sessions as instructor (assigned course or session instructor) and/or enrolled student; range ≤ 62 days (`422 RANGE_INVALID`). Own record status follows with the attendance module. | UC-02 · S01, S02, I01 |
| GET | `/sessions?from&to&courseId&state` | I (assigned), A | Session list, range ≤ 62 days. | UC-07 · I01 |
| GET | `/sessions/{id}` | S (enrolled), I (assigned), A | Detail: state, mode, room, policy snapshot, windows, `planVersion`, `version`. Not visible → `404`. Students' own window results follow with the attendance module. | UC-02, UC-03 · S03, I02 |
| PATCH | `/sessions/{id}` | I (assigned), A | `roomId`, `masterType`, `additionalEvidenceEnabled`, until `ENDED`. A busy room → `409 ROOM_CONFLICT` (for a running session only the rest of it counts). While the session runs, a new room or mode takes over the remaining windows: devices of both rooms get their schedule again, students get `SESSION_MOVED`, and a switch to `MOBILE` makes the caller the operator. `422 ADDITIONAL_EVIDENCE_NOT_ALLOWED` if the policy forbids additional evidence. | UC-07 · I02 |
| GET | `/sessions/{id}/device` | I (assigned), A | The Physical Master in the session's room: state, `online`, last report, firmware, open alert types (I10). `404 NO_DEVICE_IN_ROOM`; `409 SESSION_INVALID_STATE` once the session is over. | UC-15 · I02 |
| POST | `/sessions/{id}/device/commands/{resync\|identify\|reboot}` | I (assigned), A | Same commands as `/devices/{id}/…`, audited with the instructor as actor; `identify`/`reboot` need a reporting device (`409 DEVICE_NOT_REPORTING`). | UC-15 · I02 |
| POST | `/sessions/{id}/start` | I (assigned), A | `SCHEDULED → ACTIVE` from 15 min before `startsAt` (`409 SESSION_TOO_EARLY`); copies the policy snapshot and plans the windows (§7.3). Body `{ masterType? }`. Creating `PENDING` records follows with the attendance module. | UC-06, UC-07 · I02 |
| POST | `/sessions/{id}/pause` · `/resume` | I (assigned), A | `ACTIVE ↔ PAUSED`; resume returns the shifted window plan and a new `planVersion` (§7.3). | UC-06 5a · I03 |
| POST | `/sessions/{id}/end` | I (assigned), A | `ACTIVE|PAUSED → ENDED`; cuts the window plan (§7.3). Evaluation follows with the attendance module. | UC-06, UC-07 · I03 |
| POST | `/sessions/{id}/cancel` | I (assigned), A | `SCHEDULED → CANCELLED` with `reason`. Audited; student notification follows with the notifications module. | UC-07 |
| GET | `/sessions/{id}/plan` | I (assigned; after the start only the operator) | Mobile Master plan: one BLE token per window (times `null` until the start) and `planVersion`. Only for `masterType = MOBILE` (`409 NOT_A_MOBILE_SESSION`), from 15 min before the start. | UC-06 · I03 |
| GET | `/sessions/{id}/live` | I (assigned) | Per-window evidence counts, verified so far (polled every 5 s). | UC-06 · I03 |
| GET | `/sessions/{id}/qr` | I (assigned) | Current QR token for the instructor's screen when additional evidence is enabled. | UC-04 |

Every session command (`PATCH`, `start`, `pause`, `resume`, `end`, `cancel`) accepts `If-Match: "<version>"` (`412 SESSION_VERSION_MISMATCH`), runs in one transaction and is audited (`SESSION_STARTED`, …). A concurrent change detected on save gives `409 SESSION_CHANGED`. Physical Master sessions will be started and ended automatically by the session clock job at `startsAt`/`endsAt` (SCN-01), which comes with the background jobs; instructors can still end early or pause.

### 6.5 `attendance`

| Method | Path | Roles | Purpose | UC / Screen |
|---|---|---|---|---|
| POST | `/me/evidence` | S (bound phone) | `{ clientSentAt, items[1..100] }`; each item `{ eventId, sessionId, source: BLE|QR_CODE|NFC_TAG, identifier | token, observedAt, rssi? }`. One result per item (§7.2). Used online and for offline sync. | UC-03, UC-04 · S03, S04 |
| GET | `/me/attendance?termId` | S | Per course: counts per status and `attendanceRatio` = (VERIFIED + MANUALLY_APPROVED) / decided records. | UC-05 · S05 |
| GET | `/me/attendance/records?courseId` | S | Own records, newest first, with valid windows. | UC-05 · S05 |
| GET | `/me/attendance/records/{recordId}` | S (own) | Window-by-window evidence (time, source, status) and decisions with reasons; another student's record → `404`. | UC-05 · S06 |
| GET | `/sessions/{id}/records?status` | I (assigned), A | Records of a session with `validWindows[]`. | UC-06 · I04 |
| GET | `/sessions/{id}/live` | I (assigned), A | Per window the number of students with valid evidence, record counts per status, enrolled count; polled while broadcasting. | UC-06 · I03 |
| GET | `/records/{recordId}` | I (assigned), A | Record with evidence summary and review history. | UC-09 · I06 |
| GET | `/review-queue?courseId&sessionId&cursor` | I (assigned), A | `REVIEW_REQUIRED` records of the courses the caller manages. | UC-09 · I05 |
| POST | `/records/{recordId}/reviews` | I (assigned), A | `{ decision: APPROVED|REJECTED, reason }` (reason mandatory), optional `If-Match`. Returns the record. Not `REVIEW_REQUIRED` (e.g. late evidence verified it, 3a) → `409 RECORD_NOT_REVIEWABLE`. Audited (`ATTENDANCE_REVIEWED`). | UC-09 · I06 |
| POST | `/records/{recordId}/marks` | I (assigned), A | `{ present, reason }`, optional `If-Match`: present → `MANUALLY_APPROVED`, absent → `REJECTED`, from any status after the start (I09). Already that status → `409 RECORD_ALREADY_MARKED`. Writes an `AttendanceReview`, audited (`ATTENDANCE_MARKED`), student notified like a review. | UC-09 · I09 |
| POST | `/reviews/bulk` | I (assigned), A | `{ recordIds[≤100], decision, reason }` → per record `DECIDED`, `NOT_REVIEWABLE`, `FORBIDDEN` or `NOT_FOUND` (3b). | UC-09 · I05 |
| GET | `/sessions/{id}/qr` | I (assigned), A | QR payload of the current window while the session is `ACTIVE` and additional evidence is enabled; `expiresAt` = window end. Served by `scheduling`. | UC-04 |

### 6.6 `devices`

| Method | Path | Roles | Purpose | UC / Screen |
|---|---|---|---|---|
| GET | `/devices?state&roomId` | A | Fleet of the institution (decommissioned devices hidden unless `state=DECOMMISSIONED`): state, `online`, last seen, firmware, room, config versions, open alerts. | UC-15 · W07 |
| POST | `/devices/claims` | A | `{ serialNumber, pairingCode, roomId }` → registers the device in the room, signs its certificate, creates the default config and publishes the schedule. Wrong or expired code → `422 PAIRING_CODE_INVALID` (3a); room taken → `409 ROOM_HAS_DEVICE`; no CA configured → `503 DEVICE_CA_NOT_CONFIGURED`. Audited. | UC-14 · W08 |
| GET | `/devices/{id}` | A | Detail: desired vs reported config version, certificate validity, open alerts. | UC-15 · W08 |
| PATCH | `/devices/{id}/config` | A | `txPowerDbm` (−24…20), `advIntervalMs` (100…10240), `displayMode`, `locale` → `202`, new `desiredVersion`; the device applies it when connected (4a). Audited. | UC-15 · W08 |
| PUT | `/devices/{id}/room` | A | Move to another room (`ROOM_HAS_DEVICE`); republishes the schedule. | UC-14 |
| POST | `/devices/{id}/resync` | A | Republishes the schedule and sends a `RESYNC` command → `202 { commandId }`. | UC-15 |
| POST | `/devices/{id}/reboot` | A | Sends a `REBOOT` command → `202 { commandId }`. Refused with `409 DEVICE_NOT_REPORTING` while the device is silent (the broker would hold the command and restart it whenever it reconnects). Audited. | UC-15 · W08 |
| POST | `/devices/{id}/identify` | A | Sends an `IDENTIFY` command → `202 { commandId }`: the display flashes white and the LED blinks for 30 s so the admin can find the device. Harmless, but refused with `409 DEVICE_NOT_REPORTING` like a restart, so stale requests do not pile up at the broker. Audited (`DEVICE_IDENTIFY_REQUESTED`). | UC-14, UC-15 · W08 |
| GET | `/devices/{id}/commands` | A | The latest 20 commands (newest first) with the device's answer: `SENT`, `ACKNOWLEDGED`, `FAILED` + `error`. | UC-15 · W08 |
| POST | `/devices/{id}/decommission` | A | Releases the room, revokes the certificate, closes alerts. The serial can be registered again. Audited. | — |
| GET | `/device-alerts?status` | A | `DEVICE_OFFLINE`, `SAFE_HOLD` (`OTA_FAILED` with OTA); open and acknowledged by default. | UC-15 2a · W02 |
| POST | `/device-alerts/{id}/acknowledge` | A | `OPEN → ACKNOWLEDGED`; alerts still close by themselves on recovery (SCN-08). | UC-15 |
| POST | `/device-provisioning/enrolments` | Dev | `{ serialNumber, pairingCode, csrPem, firmwareVersion, hwRevision? }` → `202 { expiresAt, pollAfterSeconds }`. Invalid CSR → `422 CSR_INVALID`; registered serial → `409 DEVICE_ALREADY_REGISTERED`. | UC-14 · §7.5 |
| POST | `/device-provisioning/enrolments/{serialNumber}/poll` | Dev | `{ pairingCode }` → `202 { status: PENDING }` or `200 { status: CLAIMED, deviceId, certificatePem, caCertificatePem, mqtt: { host, port, topicRoot } }` (for 60 min after the claim). | UC-14 |

### 6.7 `reporting`

| Method | Path | Roles | Purpose | UC / Screen |
|---|---|---|---|---|
| GET | `/reports/courses/{courseId}?from&to` | I (assigned), A | Per-student ratio, per-session status counts, `belowThreshold` flag (2a). | UC-10 · I08 |
| GET | `/reports/institution?termId&department&courseId` | A | Institution statistics. | UC-17 · W10 |
| POST | `/reports/exports` | I, A | `{ scope: COURSE|INSTITUTION, format: CSV|PDF, filters }` → `202` export; logged. | UC-10, UC-17 · I08, W10 |
| GET | `/reports/exports` · `/{id}` · `/{id}/file` | owner | The caller's exports; status; download (`409 EXPORT_NOT_READY` / `EXPORT_EXPIRED`). Files expire after 7 days. | UC-10 |
| GET | `/dashboard/institution` | A | Today in the institution's time zone: sessions (today, live, ended, cancelled), records verified today, records awaiting review, devices (total, online, Safe Hold, open alerts). | W02 |
| GET | `/retention/runs` | A | Retention run log (deleted/anonymised/postponed counts). | UC-17 |

### 6.8 `import`

| Method | Path | Roles | Purpose | UC / Screen |
|---|---|---|---|---|
| GET | `/imports` | A | Recent imports. | W05 |
| POST | `/imports` | A | Multipart file + `entityType` (`USERS`, `COURSES`, `ROOMS`, `ENROLLMENTS`) → job with detected columns, proposed mapping (TR/EN headers), field list and the first 5 rows. | UC-13 · W05 |
| PUT | `/imports/{id}/mapping` | A | Confirm/correct mapping → validation starts (`202`). | UC-13 · W05 |
| GET | `/imports/{id}` | A | Status, counts, summary. | UC-13 · W06 |
| GET | `/imports/{id}/rows?status=INVALID` | A | Row preview with errors. | UC-13 · W06 |
| POST | `/imports/{id}/commit` | A | Commit valid rows (`202`); no valid rows → `409 NOTHING_TO_COMMIT` (4a). | UC-13 · W06 |
| GET | `/imports/{id}/skipped-rows.csv` | A | Skipped rows for correction in the SIS (SCN-06). | UC-13 |
| POST | `/imports/{id}/cancel` | A | Cancel before commit. | UC-13 |
| POST · GET | `/integrations/imports` · `/{id}` | Int (`X-Api-Key`) | Same pipeline with JSON rows in PRUVISION field names (mapping implicit); optional `autoCommit`. | UC-13 · NFR-E1 |

### 6.9 `platform`, `audit`, `notifications`

| Method | Path | Roles | Purpose | UC / Screen |
|---|---|---|---|---|
| GET | `/platform/health` | SA, SU | Database round trip, MQTT connection, outbox backlog (pending, retrying, given up), institution and device counts. | UC-18 · P01 |
| GET | `/platform/fleet` · `/fleet/devices` | SA, SU | Device counts per institution, state, firmware; device list for pilot groups (no rooms, no personal data). | UC-18 · P01, P03 |
| GET · POST | `/platform/firmware-releases` | SA | Upload signed image (`version`, `sha256`, `signature`). | UC-18 · P03 |
| POST | `/platform/firmware-rollouts` | SA | `{ releaseId, deviceIds[] }` pilot group. | UC-18 · P03 |
| GET | `/platform/firmware-rollouts/{id}` | SA | Per-device result: `PENDING`, `DOWNLOADING`, `SUCCEEDED`, `ROLLED_BACK`. | UC-18 4a |
| GET · POST | `/platform/admins` | SU | Platform staff incl. pending invitations; an account that can sign in gets the role at once, others are invited. | UC-19 |
| DELETE | `/platform/admins/{userId}/roles/{role}` | SU | `409 LAST_SUPERADMIN`. | UC-19 |
| POST | `/platform/institutions/{id}/admins` | SU | Invite another Institution Admin. | UC-19 |
| GET | `/firmware/{releaseId}/image?token` | Dev (signed link) | Image download from the `ota` message; the token is a short-lived JWT (`typ: firmware`). | UC-18 |
| GET · PATCH | `/platform/settings` | SU | Platform-wide settings. | UC-19 |
| GET | `/platform/audit-log` | SU | Platform audit. | UC-19 |
| GET | `/audit-log?action&actorId&entityType&from&to` | A | Tenant audit log. | NFR-S5 |
| GET | `/me/notifications` | S, I | In-app notifications. | S07 |
| POST | `/me/notifications/{id}/read` · `/read-all` | S, I | Mark read. | S07 |

### 6.10 `sis`

Outbound calls to the SIS are specified in `sdd/sis-integration.md`. The admin endpoints:

| Method | Path | Roles | Purpose | UC / Screen |
|---|---|---|---|---|
| GET · PUT | `/integrations/sis` | A | Connection: provider, base URL, API key (write-only; only its prefix is returned; required again when the address changes), student e-mail template, sync hour, `enabled`, `inviteNewMembers`. `GET` also carries push counts and the last run. | UC-13 · W06 |
| POST | `/integrations/sis/test` | A | Calls the SIS `GET /terms`; returns its terms or the error code. | UC-13 · W06 |
| GET · PUT | `/integrations/sis/terms` | A | SIS terms with their links to PRUVISION terms. | UC-13 · W06 |
| POST | `/integrations/sis/sync` | A | Start a run (`202`); `409 SYNC_RUNNING` if one is active. | UC-13 · W06 |
| POST | `/integrations/sis/runs/{id}/confirm` | A | Apply a run stopped as `NEEDS_CONFIRMATION` (mass-removal guard). | UC-13 · W06 |
| GET | `/integrations/sis/runs` · `/{id}` | A | Run history; one run with counts and issues. | UC-13 · W06 |
| GET | `/integrations/sis/sections?termId` | A | Section ↔ course links. | UC-13 · W06 |
| POST | `/integrations/sis/sections/merge` | A | `{ sectionKeys[] }` → one course; only courses without sessions (`409 COURSE_HAS_SESSIONS`). | UC-13 · W06 |
| POST | `/integrations/sis/sections/assign` | A | `{ sectionKeys[], courseId }` → the sections are taught as an existing course of the linked term (`COURSE_TERM_MISMATCH`, `SIS_TERM_NOT_LINKED`). | UC-13 · W06 |
| GET | `/integrations/sis/pushes?status=FAILED` | A | Attendance pushes and their last error. | UC-13 · W06 |
| POST | `/integrations/sis/pushes/{sessionId}/retry` | A | Send again. | UC-13 · W06 |

In identity, `POST /users/{userId}/invitation` (A) sends a new invitation to a member who is still `INVITED` (`409 NOT_INVITED` otherwise). A synchronisation adds people without e-mailing them unless `inviteNewMembers` is on, because student addresses are generated from a template.

Panel page: `/imports/sis` (linked from W05 and the command palette).

---

## 7. Key contracts and flows

### 7.1 Broadcast identifiers and QR tokens `[AD-10]`

- Each session gets a random 256-bit `identifierSecret` when it is generated (owned by `scheduling`, encrypted at rest).
- Tokens are computed with one pure function in the shared kernel. The backend and the firmware implement it identically:

  ```
  bleToken(w) = first16bytes( HMAC-SHA256(identifierSecret, "PV1|BLE|" || u8(w)) )
  qrMac(w)    = first12bytes( HMAC-SHA256(identifierSecret, "PV1|QR|"  || u8(w)) )
  QR payload  = "pvq1." base64url(sessionId) "." w "." base64url(qrMac(w))
  ```

- The Physical Master receives the secrets of upcoming sessions in its schedule (§8). It derives tokens locally, so it can keep broadcasting in Offline Operation. The Mobile Master receives only the derived tokens of one session (`GET /sessions/{id}/plan`).
- The API treats the BLE token as **opaque hex** (8 or 16 bytes). How it is encoded on air (service data vs. a rotating 128-bit service UUID, needed for iOS advertising) is decided by the WP3 feasibility results and does not change the API. The verifier compares the received prefix in constant time.
- **NFC (later):** a static tag can be copied, so NFC evidence is accepted only from tags that produce a per-tap MAC (e.g. NXP NTAG 424 DNA "SUN" messages). Without such tags, NFC stays disabled.

### 7.2 Evidence submission (UC-03, UC-04, SCN-01, SCN-03)

`POST /api/v1/me/evidence`

```json
{
  "clientSentAt": "2026-11-12T09:31:04.120Z",
  "items": [
    {
      "eventId": "0193a6c2-7d1e-7c3a-9f10-2b5e8d1f4a01",
      "sessionId": "0193a5f0-1111-7aaa-8bbb-000000000001",
      "source": "BLE",
      "identifier": "9f2c41d07ab35e6610c2d4e8f0a1b2c3",
      "observedAt": "2026-11-12T09:12:40.512Z",
      "rssi": -67
    },
    {
      "eventId": "0193a6c2-7d1e-7c3a-9f10-2b5e8d1f4a02",
      "sessionId": "0193a5f0-1111-7aaa-8bbb-000000000001",
      "source": "QR_CODE",
      "token": "pvq1.AZOl8BEReqqLuwAAAAAAAQ.3.u8F1q2nA0x9Zk2Lw",
      "observedAt": "2026-11-12T09:31:02.004Z"
    }
  ]
}
```

Response `200`:

```json
{
  "results": [
    { "eventId": "…4a01", "status": "ACCEPTED",  "windowIndex": 2, "recordStatus": "PENDING" },
    { "eventId": "…4a02", "status": "DUPLICATE", "windowIndex": 3, "recordStatus": "PENDING" }
  ]
}
```

| Item status | Meaning (Fig. 8–9) |
|---|---|
| `ACCEPTED` | Valid evidence stored. |
| `DUPLICATE` | Same `(studentId, eventId)` already processed; the original result is returned (NFR-R2). The client removes it from its queue. |
| `EXCLUDED` | Stored for transparency but not counted; `reason`: `OUTSIDE_WINDOW` (corrected `observedAt` outside window ± tolerance), `TOO_OLD` (> 24 h before receipt, NFR-R3), `CLOCK_INVALID` (> 2 min in the future after correction). |
| `REJECTED` | Not stored; `reason`: `SESSION_NOT_FOUND`, `NOT_ENROLLED`, `SESSION_NOT_ACTIVE` (no window plan yet), `IDENTIFIER_INVALID`, `WINDOW_CLOSED` (QR received after window + tolerance), `ADDITIONAL_EVIDENCE_DISABLED`, `ADDITIONAL_EVIDENCE_ALREADY_USED` (one QR/NFC item per window, UC-04 4b), `DEVICE_NOT_BOUND` (token without `did`), `SOURCE_NOT_SUPPORTED` (NFC for now). |

The client removes `ACCEPTED`, `DUPLICATE`, `EXCLUDED` and `REJECTED` items from its queue and retries only on transport errors or `5xx`.

Processing in `EvidenceService.submit` (per item, in order):

1. No `did` in the access token → every item `REJECTED DEVICE_NOT_BOUND`.
2. `(studentUserId, eventId)` already stored → `DUPLICATE`.
3. Load the `SessionContext` once per session in the request through `SchedulingFacade` (window plan, tolerance, decrypted secret) and check the enrolment.
4. Correct the phone clock: `observedAt' = observedAt + (receivedAt − clientSentAt)`.
5. Run the `EvidenceVerifier` for `source` (`attendance/domain/verifiers.ts`):
   - **BLE:** the identifier must equal the first 8 or 16 bytes of one window's token (constant-time comparison), then `observedAt'` is checked against that window ± tolerance.
   - **QR:** the payload must carry this session and a valid MAC. The **server's receive time** must be inside the window ± tolerance, because a photo of the code can be forwarded (UC-04 4a).
6. In one transaction:
   - create the record if the `SessionStarted` handler has not done so yet;
   - enforce one additional evidence per window;
   - insert the evidence.

   A unique violation from a parallel request rolls the transaction back and is reported as `DUPLICATE`.
7. If the item is valid, the session has `ENDED` and the record is `REVIEW_REQUIRED`, re-evaluate that record at once (Fig. 11). The new status comes back as `recordStatus`.

The client sends `sessionId` from its schedule; `windowId` (shown in Fig. 8) is resolved by the server from the identifier, so a client cannot claim a window.

### 7.3 Session lifecycle and windows

```
SCHEDULED --start--> ACTIVE --pause--> PAUSED --resume--> ACTIVE --end--> ENDED
SCHEDULED --cancel--> CANCELLED
```

- **Slot changes:** adding, editing or deleting a timetable slot replaces its upcoming `SCHEDULED` sessions at once (started, ended and cancelled ones stay) and republishes the room's device schedule; the term-wide generation only fills gaps. A slot must last at least one minute per verification window (`422 SLOT_TOO_SHORT`).
- **Generation (UC-12):** each weekly slot is expanded over the term in the institution's time zone (`InstitutionSettings.timeZone`, default `Europe/Istanbul`) with Luxon, so daylight-saving changes keep the local time. Days without classes are skipped. Each session gets a random 256-bit `identifierSecret`, stored encrypted with AES-256-GCM (`SecretBox`, key `DATA_ENCRYPTION_KEY`).
- **Start:**
  - Allowed from 15 minutes before `startsAt`.
  - The policy snapshot `{ policyVersionId, windowCount, requiredCount, toleranceMinutes, additionalEvidenceAllowed }` is copied into the session.
  - The windows split `[max(now, startsAt), endsAt)` into `windowCount` back-to-back windows of equal length, numbered from 1 (W1 … Wn). Every moment of the lecture therefore belongs to exactly one window.
  - Each window must be at least one minute long (`409 SESSION_ALREADY_OVER`).
  - Creating one `PENDING` record per enrolled student follows with the attendance module.
- **Pause/resume (SCN-04):** pauses are stored as `SessionPause` intervals. On resume:
  - finished windows stay as they were;
  - the window in progress is extended by the pause;
  - later windows move by the pause;
  - `planVersion` increases.

  Window rows are updated in place (upsert by `sessionId + index`), so their IDs, which evidence will refer to, never change. Tokens depend only on the index and stay the same. For a Physical Master session the change will be sent as an MQTT command.
- **End:** the window in progress is cut at the end time (or at the start of the pause if the session was paused) and windows not yet started are dropped, so evaluation counts only windows that were held. `SessionEnded` → `attendance.evaluate-session` follows with the outbox.
- **Cancel:** only `SCHEDULED` sessions.
- **Room and mode:** change only while `SCHEDULED`.
- **Additional evidence:** can be switched until the end. Before the start the course's current policy decides; afterwards the snapshot does.

The aggregate (`scheduling/sessions/domain/attendance-session.ts`) is plain TypeScript and holds these rules. The service loads it through the `SessionRepository` port, applies one command and saves it with an optimistic version check.

### 7.4 Evaluation and review (FR-06, FR-11, Fig. 11)

- **Rule engine** (`attendance/domain/evaluation.ts`), a pure function:

  ```ts
  evaluate({ requiredCount, heldWindows, validWindows }): Evaluation
  // valid = distinct held windows with ≥ 1 VALID item
  // required = min(requiredCount, heldWindows.length)   // sessions ended early
  // required > 0 && valid >= required ? VERIFIED : REVIEW_REQUIRED
  ```

  It never returns an absent result (NFR-R1). With no window held, nobody is verified.
- **Record state machine (Fig. 11):**
  - An evaluation moves `PENDING` to its outcome.
  - Late valid evidence can lift `REVIEW_REQUIRED` to `VERIFIED`, never lower a status.
  - Only a review moves `REVIEW_REQUIRED` to `MANUALLY_APPROVED` or `REJECTED`.
  - A manual mark (I09) sets `MANUALLY_APPROVED` or `REJECTED` from any status; later evaluations and late evidence leave both alone.
- **Event flow:**
  - `SessionStarted` → one `PENDING` record per enrolled student (`createMany … skipDuplicates`).
  - `SessionEnded` → records for students enrolled meanwhile are added, then all `PENDING`/`REVIEW_REQUIRED` records are evaluated in one transaction.
  - Both handlers are idempotent.
- **Concurrency:** record updates use an optimistic `version`. A review checks `If-Match` (`412 RECORD_VERSION_MISMATCH`) and the version on save (`409 RECORD_CHANGED`).
- **Review transaction:** a review writes `AttendanceReview` and `AuditEntry` in the same transaction as the status change. The student notification comes with the notifications module.

### 7.5 Physical Master provisioning (UC-14, SCN-07)

```
Device (Provisioning)                       Backend                       Admin (W08)
  generate key pair, show serial + code
  POST /device-provisioning/enrolments ---> store pending enrolment
                                            (code hash, CSR, TTL 15 min)
                                                                 <--- POST /devices/claims
                                            verify code, bind institution + room,
                                            sign CSR with device CA, audit
  POST …/{serial}/poll -------------------> 200 { deviceId, cert, caChain, mqtt }
  connect MQTT (mTLS) -> CONNECTING -> CONFIG_SYNC -> READY
```

- Wi-Fi credentials are given locally (ESP-IDF provisioning); this is outside the API.
- **Pairing codes:** 8 characters of Crockford base32, generated and shown by the device. Dashes and spaces are ignored. They are single use, valid for 15 minutes, and stored as `sha256(serial:code)`. Both enrolment endpoints use the stricter auth rate limit.
- **Certificates:** the CSR must be a correctly self-signed EC P-256 request. `DeviceCertificateAuthority` (`@peculiar/x509` on WebCrypto) issues a one-year certificate with `CN = deviceId` and extended key usage `clientAuth`. The CA comes from `DEVICE_CA_CERT_PEM_B64` / `DEVICE_CA_KEY_PEM_B64`; `scripts/create-dev-device-ca.ts` creates a development CA. Revocation is recorded in `DeviceCertificate.revokedAt`; publishing a CRL to the broker comes with the MQTT adapter.
- The private key never leaves the device.

### 7.6 Import pipeline (UC-13, SCN-06)

`UPLOADED → MAPPING_PROPOSED → (PUT mapping) VALIDATING → VALIDATED → (commit) COMMITTING → COMMITTED`, or `FAILED` / `CANCELLED`.

- Validation and commit are outbox handlers (`import.ValidationRequested`, `import.CommitRequested`); they move to BullMQ with Redis.
- The uploaded file is kept under `FILES_DIR` until the commit or cancellation; the rows (`ImportRow.raw`, `errors`) keep what `skipped-rows.csv` needs.
- Validation: syntactic rules per row (`import/domain/row-rules.ts`), duplicates inside the file, then references through the owning modules (terms, courses, members with the right role; invited members count).
- Rows are written through the `MemberImport` (identity) and `CatalogImport` (scheduling) facades, matched by natural keys (e-mail, room name, term + course code), so importing a file twice changes nothing. An import never removes roles, instructors or enrolments. New people get the UC-11 invitation.
- A row that became invalid between validation and commit is `SKIPPED` with the error code; other errors retry the job, and committed rows are not written again.

---

## 8. MQTT device interface (NFR-E2)

- **Transport:** MQTT 3.1.1 over TLS 1.2+, port 8883, client certificate per device, `clientId = deviceId`. 3.1.1 because Mosquitto, ESP-IDF's esp-mqtt and the in-process test broker all support it and no MQTT 5 feature is needed. The full device contract is in `sdd/device-protocol.md`.
- **Root:** `pv/v1/d/{deviceId}/`.
- The backend subscribes to `pv/v1/d/+/<topic>` from one API instance. Several instances would need MQTT 5 shared subscriptions.

| Topic (suffix) | Direction | QoS / retained | Payload (main fields) |
|---|---|---|---|
| `status` | device → backend | 1 / retained; also the Last Will (`state: "OFFLINE"`) | `state`, `firmwareVersion`, `configVersion`, `scheduleVersion`, `timeSource` (`SNTP`, `RTC`, `NONE`), `uptimeS`, `wifiRssi`, `ts` |
| `events` | device → backend | 1 | `type` (`STATE_CHANGED`, `SAFE_HOLD_ENTERED`, `SAFE_HOLD_EXITED`, `BROADCAST_STARTED`, `BROADCAST_STOPPED`), `details`, `ts` |
| `schedule` | backend → device | 1 / retained | `scheduleVersion`, `validUntil`, `sessions[]` (`sessionId`, `courseCode`, `startsAt`, `endsAt`, `windows[]`, `identifierSecret`, `qrEnabled`) for the next 7 days |
| `config/desired` | backend → device | 1 / retained | `configVersion`, `txPowerDbm`, `advIntervalMs`, `displayMode`, `locale` |
| `config/reported` | device → backend | 1 | `configVersion`, applied values |
| `cmd` | backend → device | 1 | `cmdId`, `type` (`SESSION_PAUSE`, `SESSION_RESUME`, `SESSION_END`, `RESYNC`, `REBOOT`, `IDENTIFY`), `args` |
| `cmd/ack` | device → backend | 1 | `cmdId`, `result`, `error` |
| `time/req` · `time/res` | both | 0 | `seq`, `deviceTs` / `serverTs`, a cross-check for SNTP |
| `ota` | backend → device | 1 | `rolloutId`, `version`, `url` (short-lived signed HTTPS URL), `sha256`, `signature` |
| `ota/status` | device → backend | 1 | `rolloutId`, `phase`, `result` (`SUCCEEDED`, `ROLLED_BACK`, `FAILED`) |

- **ACL (Mosquitto pattern on the certificate CN):**
  - a device may publish only to its own `status`, `events`, `config/reported`, `cmd/ack`, `time/req` and `ota/status`;
  - it may subscribe only to its own `schedule`, `config/desired`, `cmd`, `time/res` and `ota`.
- **Retained secrets:** retained `schedule` messages contain session secrets. They are readable only by that device's certificate, cover at most 7 days and are cleared when the device is decommissioned.
- **Schedule content (implemented in `DeviceScheduleService`):**
  - Only the room's `PHYSICAL` sessions that are not over, for the next 7 days.
  - Each entry carries `identifierSecret` (base64), `toleranceMinutes`, `qrEnabled` and the **window plan**.
  - Before the start the plan is computed exactly as the session clock will create it: windows over `[startsAt, endsAt)` with the course's current `windowCount`, because the clock starts sessions as of `startsAt`. The device therefore broadcasts the right tokens even in Offline Operation (NFR-R4); the e2e test checks the equality.
  - `scheduleVersion` = build time in epoch seconds.
- **Port:** the backend talks to devices through the `DeviceChannel` port (`publishSchedule`, `publishDesiredConfig`, `sendCommand`, `offerFirmware`, `forget`). `MqttDeviceChannel` is bound when `MQTT_URL` is set, `LoggingDeviceChannel` otherwise.
- **Incoming messages:** `DeviceMessageHandler` routes them; `status` goes to `DeviceTelemetryService.handleStatus(deviceId, payload)`. It updates `lastSeenAt`, state, firmware, config, schedule versions and time source, ignores unknown states, closes `DEVICE_OFFLINE`, and opens or closes `SAFE_HOLD`.
- **Presence:** the `devices` presence job raises `DEVICE_OFFLINE` when `lastSeenAt` is older than the institution limit, and `SAFE_HOLD` on the matching state. Both alerts close automatically on recovery (UC-15 2a, SCN-08).

---

## 9. Events and background jobs

- `Outbox.publish(type, payload, institutionId)` writes an `OutboxEvent` row in the caller's transaction.
- `OutboxRelay` delivers pending events every `OUTBOX_POLL_MS` (default 1000 ms; `0` in tests, which call `drain()` themselves) to handlers registered with `Outbox.subscribe`. Each handler runs in its own CLS context, so `@Transactional()` works outside requests.
- A failing handler leaves the event pending: `attempts` and `lastError` are recorded, and the relay gives up after 10 attempts. `/platform/health` shows the backlog.
- Delivery is at least once, so handlers are idempotent.
- One relay per process. Several API instances would need `FOR UPDATE SKIP LOCKED` claiming.
- Audit entries are written in the producer's transaction, not through events (NFR-S5).
- The outbox handlers and timers below move to BullMQ when Redis is introduced.

| Event (outbox) | Producer | Consumers |
|---|---|---|
| `scheduling.SessionStarted` | scheduling | attendance (create records) |
| `scheduling.SessionEnded` | scheduling | attendance (evaluate); sis (mark push dirty) |
| `scheduling.SessionChanged`, `scheduling.SessionsGenerated` | scheduling | devices (republish the room schedule) |
| `scheduling.SessionCancelled`, `scheduling.SessionMoved` | scheduling | notifications (students, instructors); sis (`SessionCancelled` only, if already pushed) |
| `policy.PolicyChanged` | policy | devices (window plans in schedules) |
| `attendance.RecordsEvaluated` | attendance | notifications (student; instructor if review required); sis (mark push dirty) |
| `attendance.RecordReviewed` | attendance | notifications (student); sis (mark push dirty) |
| `devices.DeviceAlertOpened` | devices | notifications (Institution Admins) |
| `devices.OtaStatusReported` | devices | platform (roll-out target status) |
| `reporting.ExportRequested` | reporting | reporting (render CSV/PDF) |
| `import.ValidationRequested`, `import.CommitRequested` | import | import (validate, commit) |

| Timer | Interval | Notes |
|---|---|---|
| Session clock | `SESSION_CLOCK_MS` (30 s) | Starts `PHYSICAL` sessions as of `startsAt` (actor `SYSTEM`); ends `ACTIVE` sessions after their last window and `PAUSED` ones 30 min after it, so every session is evaluated. Each session in its own transaction; a failure is retried at the next tick. |
| Device presence | `DEVICE_PRESENCE_MS` (60 s) | Opens `DEVICE_OFFLINE` for devices silent longer than `InstitutionSettings.deviceOfflineAlertMinutes` (default 15), at most one open alert per type. |
| SIS sync | `SIS_SYNC_MS` (5 min) | Starts a run for each enabled connection whose `syncHourLocal` has passed today and that has not run today. |
| SIS push | `SIS_PUSH_MS` (15 s) | Sends one snapshot per dirty session; back-off 1 min doubling to 6 h, `FAILED` after 20 attempts. |
| Retention | `RETENTION_MS` (24 h) | Per institution: deletes evidence older than `evidenceRetentionDays`; anonymises records older than `recordRetentionDays` (random student ID, review reasons cleared, counts kept); records under review are postponed (UC-17 4a). Each run is a `RetentionRun`. Also deletes export files past their expiry. |

**Push and data residency.** Push messages pass through FCM, whose servers are not guaranteed to be in Turkey. Push payloads therefore carry only a notification ID and a generic text; the content is fetched from the API (NFR-L2).

---

## 10. Data ownership (Prisma multi-file schema, one file per module)

| Module | Tables |
|---|---|
| institution | `Institution`, `InstitutionSettings` |
| identity | `UserAccount` (incl. password hash and lockout), `Membership` (roles as an enum array), `PlatformRoleAssignment`, `RefreshToken`, `Invitation`, `PasswordReset`, `StudentDeviceBinding`, `IntegrationApiKey` |
| policy | `PolicyVersion` (scope `INSTITUTION` or `COURSE`) |
| scheduling | `Term`, `CalendarException`, `Room`, `Course`, `CourseInstructor`, `Enrollment`, `TimetableSlot`, `AttendanceSession` (with `policySnapshot`, `identifierSecret`), `VerificationWindow`, `SessionPause` |
| attendance | `AttendanceRecord`, `AttendanceEvidence`, `AttendanceReview` |
| devices | `PhysicalMaster`, `DeviceEnrolment`, `DeviceCertificate`, `DeviceConfig`, `DeviceCommand`, `DeviceAlert` |
| import | `DataImportJob`, `ImportRow` |
| reporting | `ReportExport`, `RetentionRun` |
| platform | `FirmwareRelease`, `FirmwareRollout`, `RolloutTarget`, `PlatformSetting` |
| audit | `AuditEntry` (application DB role has `INSERT`/`SELECT` only) |
| notifications | `Notification`, `PushToken` |
| sis | `SisConnection` (API key sealed with `SecretBox`), `SisTermLink`, `SisSectionLink`, `SisEnrolment`, `SisSyncRun`, `SisPush` |
| shared | `OutboxEvent` |

Every tenant table has `institutionId`, which is part of composite indexes and unique keys. Repositories always filter by it (§2.1 rule 2), and e2e tests try cross-tenant access. PostgreSQL RLS can be enabled later as a second barrier.

The schema lives in `apps/api/prisma/schema/` (one `.prisma` file per module). The first migration, `20261022210000_init`, creates 42 tables.

---

## 11. NFR traceability

| NFR | Design element |
|---|---|
| NFR-R1 | Rule engine has no absent outcome; `REJECTED` only through review (§7.4) |
| NFR-R2 | `(studentId, eventId)` unique; `DUPLICATE` result (§7.2) |
| NFR-R3 | Batch evidence endpoint, 24 h acceptance horizon |
| NFR-R4 | Device-side token derivation, 7-day schedule, `timeSource` in status (§7.1, §8) |
| NFR-P1 | Cached `SessionContext`, single insert per item, no synchronous evaluation |
| NFR-P2 | Set-based evaluation job |
| NFR-S1 | HMAC tokens per session/window, window ± tolerance check |
| NFR-S2 | `did` claim + `StudentDeviceBinding` |
| NFR-S3 | HTTPS only; MQTT mTLS with per-device certificates |
| NFR-S4 | `[AD-08]`, `TenantContext`, Prisma tenant extension, cross-tenant e2e tests |
| NFR-S5 | `audit` module, append-only DB grants |
| NFR-M1 | `policy` module, versions |
| NFR-M2 | Module map (§3), `EvidenceVerifier` strategies `[AD-11]` |
| NFR-I3 / E2 | REST (§6), MQTT (§8) |
| NFR-E1 | Import pipeline + `/integrations/imports`; SIS sync and attendance push (`sis`, `sdd/sis-integration.md`) |
| NFR-E4 | `reporting.export` (CSV, PDF) |
| NFR-U4 | Localised problem details, `locale` in profile and device config |
| NFR-L1 / L2 | Retention job, no location data in any payload, content-free push |
| NFR-K2 | Containers: `api`, `worker` (same image, different entry), `postgres`, `redis`, `mosquitto`, `web` |

---

## 12. Decisions to confirm

1. PostgreSQL + Redis/BullMQ (`[AD-03]`, `[AD-04]`). Alternative without Redis: `pg-boss` on PostgreSQL.
2. Monorepo layout (`[AD-12]`).
3. Push through FCM with content-free payloads (§9).
4. Mutual-TLS device authentication with Mosquitto (`[AD-06]`) instead of username/password per device.
5. Window shift on pause (§7.3) instead of voiding the windows that fall in the pause.
