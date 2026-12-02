# PRUVISION ↔ Student Information System Integration

| | |
|---|---|
| Status | Draft 1, 25 Oct 2026 |
| First SIS | EduMetrics (PHP 8 + MySQL, `../edumetrics`) |
| Implemented by | `apps/api` module `sis` (client); EduMetrics `api/controllers/IntegrationController.php` (server) |
| Related | `sdd/api-design.md` §4, §6.10, §9, §11; RAD UC-13, NFR-E1 |

**Scope.** RAD §1 lists integration with a specific university's production SIS as out of scope; only file/API import was promised (UC-13, NFR-E1). This document extends that scope. The RAD is not changed.

## 1. Overview

PRUVISION is the active side in both directions:

| Direction | What | How |
|---|---|---|
| SIS → PRUVISION | Terms, sections, instructors, students, enrolments | PRUVISION **pulls** (`GET`), daily and on demand |
| PRUVISION → SIS | Attendance per session | PRUVISION **pushes** a full session snapshot (`PUT`) whenever a result changes |

Consequences:

- The SIS only answers HTTP requests. It needs no job runner, queue or cron.
- Only PRUVISION has to reach the SIS on the network, never the other way.
- Timetable slots and rooms stay in PRUVISION. EduMetrics has no schedule data; the Institution Admin enters slots in PRUVISION as before.

## 2. Identity and mapping rules

| EduMetrics | PRUVISION | Rule |
|---|---|---|
| Term `(year, semester)` | `Term` | The admin creates the term in PRUVISION (with dates, which the SIS does not have) and links it to a SIS term. Only linked terms are synchronised. |
| Section `offeredcourse (courseCode, semester, year, sectionId)` | `Course` | One course per section by default, code `COMP4902-01` (section zero-padded to 2 digits). The admin can **merge** sections that are taught together into one course; then one session serves all of them and each record goes back to the student's own section. |
| `instructor.username` | `UserAccount.email`, role `INSTRUCTOR` | `username` is the instructor's e-mail in EduMetrics. |
| `student.studentNo` | `Membership.memberNumber`, role `STUDENT` | EduMetrics stores no student e-mail. The e-mail is built from the connection's template, e.g. `{studentNo}@ogr.demo.edu.tr`. |
| `studentcourse` row | `Enrollment` | Students with `status = DROPPED` count as not enrolled. |

**Section key.** A section is identified by the string `{courseCode}|{semester}|{year}|{sectionId}`, e.g. `COMP4902|Fall|2026|1`. Both sides build it the same way; PRUVISION stores it as the external key.

PRUVISION keeps all links in its own `sis` module (`SisLink`, `SisTermLink`). No other module gets an external-ID column.

## 3. Transport and authentication

- Base URL: `{EDUMETRICS}/api/integration/v1`. HTTPS in production.
- Every request carries `X-Api-Key: emk_…`. A custom header is used because Apache under CGI/FPM drops `Authorization` unless rewritten.
- Keys are created on the EduMetrics server with `php api/bin/integration-key.php create <name> --scopes=catalog.read,attendance.write`. The key is printed once; only its SHA-256 hash and an 8-character prefix are stored (`integration_client`).
- Scopes: `catalog.read` (§4), `attendance.write` (§5).
- Requests with a body use `Content-Type: application/json` (EduMetrics' `RequestGuard` rejects bodies without it).
- PRUVISION sends `User-Agent: PRUVISION-SIS/1` and times out after 10 s.
- Times are ISO 8601 in UTC with `Z`. EduMetrics stores them as UTC `DATETIME` and shows them in Europe/Istanbul.

**Errors** use EduMetrics' usual body with an added code:

```json
{ "success": false, "code": "SECTION_NOT_FOUND", "message": "Unknown section COMP4902|Fall|2026|3" }
```

| Status | Code | PRUVISION behaviour |
|---|---|---|
| 401 | `API_KEY_INVALID` | Connection marked failing; shown in the panel; not retried until settings change |
| 403 | `SCOPE_MISSING` | Same as 401 |
| 404 | `TERM_NOT_FOUND` | Sync run fails with this issue |
| 422 | `PAYLOAD_INVALID`, `SECTION_NOT_FOUND` | Push is `FAILED` (permanent); retry is manual |
| 429 | `RATE_LIMITED` | Retried with back-off |
| 5xx, network error, timeout | — | Retried with back-off |

## 4. Catalogue (scope `catalog.read`)

### 4.1 `GET /terms`

```json
{
  "success": true,
  "active": { "year": 2026, "semester": "Fall" },
  "terms": [
    { "year": 2026, "semester": "Fall", "sectionCount": 214 },
    { "year": 2026, "semester": "Spring", "sectionCount": 198 }
  ]
}
```

- `active` comes from `system_settings` (`ACADEMIC_YEAR`/`CURRENT_YEAR`, `CURRENT_SEMESTER`); `null` if unset.
- `terms` are the distinct `(year, semester)` pairs in `offeredcourse`, newest first. `semester` is passed through as stored.

### 4.2 `GET /terms/{year}/{semester}/sections?page=1`

Fifty sections per page, ordered by `courseCode, sectionId`.

```json
{
  "success": true,
  "page": 1,
  "nextPage": 2,
  "total": 214,
  "items": [
    {
      "key": "COMP4902|Fall|2026|1",
      "courseCode": "COMP4902",
      "sectionId": 1,
      "nameEN": "Graduation Project I",
      "nameTR": "Bitirme Projesi I",
      "deptCode": "COMP",
      "instructor": { "id": 17, "email": "kaya@demo.edu.tr", "fullName": "Mehmet Kaya" },
      "students": [
        { "studentNo": "22COMP1035", "fullName": "Elif Yılmaz", "status": "ACTIVE" }
      ]
    }
  ]
}
```

- `nextPage` is `null` on the last page.
- Student `status`: `ACTIVE` (0), `GRADUATE` (1), `DROPPED` (2), from `student.studentStatus`.
- Sections without students are still listed.

**Consistency.** PRUVISION reads all pages before it writes anything. If any page fails, the run fails and nothing is changed, so a partial list never withdraws students. Changes made in EduMetrics while the pages are read are picked up by the next run.

## 5. Attendance (scope `attendance.write`)

### 5.1 `PUT /attendance/sessions/{sessionId}`

`sessionId` is the PRUVISION session UUID. The body is the **complete** state of the session; the SIS replaces what it had. `POST` to the same path is accepted too, for hosts that block `PUT`.

```json
{
  "revision": 3,
  "sectionKeys": ["COMP4902|Fall|2026|1", "COMP4902|Fall|2026|2"],
  "startsAt": "2026-10-26T07:30:00Z",
  "endsAt": "2026-10-26T09:20:00Z",
  "state": "ENDED",
  "masterType": "PHYSICAL",
  "roomName": "B-204",
  "records": [
    {
      "studentNo": "22COMP1035",
      "sectionKey": "COMP4902|Fall|2026|1",
      "status": "PRESENT",
      "pvStatus": "VERIFIED",
      "decidedAt": "2026-10-26T09:20:04Z"
    }
  ]
}
```

| Field | Rule |
|---|---|
| `revision` | Positive integer, grows with every change PRUVISION records for the session |
| `sectionKeys` | 1..20 keys; every key must exist in `offeredcourse`, else `422 SECTION_NOT_FOUND` |
| `state` | `ENDED` or `CANCELLED`. A cancelled session is kept with no records, so the SIS can drop it from its counts |
| `masterType` | `PHYSICAL` or `MOBILE` |
| `records[].studentNo` | Unique within the session. Not checked against `student`: a student deleted from the SIS after the sync must not block the whole session |
| `records[].sectionKey` | One of `sectionKeys` |
| `records` when `CANCELLED` | Must be empty |
| `records[].status` | See §5.2 |
| `records[].decidedAt` | When the current status was set (evaluation or review) |

**Idempotency.** The SIS stores `revision` per session.

| Request | Response | Effect |
|---|---|---|
| New session, or `revision` greater than stored | `200 { "success": true, "result": "APPLIED" }` | Session and records replaced in one transaction |
| `revision` equal to or less than stored | `200 { "success": true, "result": "STALE" }` | Nothing |

Sending the same snapshot twice is therefore harmless, and an older snapshot that arrives late cannot overwrite a newer one.

### 5.2 Status mapping

PRUVISION never turns missing evidence into an absence (NFR-R1). The SIS must not either.

| `pvStatus` (PRUVISION) | `status` (SIS) | Counts as |
|---|---|---|
| `VERIFIED` | `PRESENT` | present |
| `MANUALLY_APPROVED` | `PRESENT` | present |
| `REJECTED` | `ABSENT` | absent |
| `REVIEW_REQUIRED` | `UNDER_REVIEW` | in the denominator, not present |

`PENDING` records are never sent: a session is first pushed after its evaluation, when every record has one of the statuses above.

Attendance rate per student, as in the PRUVISION apps:

```
rate = PRESENT / (PRESENT + ABSENT + UNDER_REVIEW)
```

### 5.3 When PRUVISION pushes

| Event in PRUVISION | Why |
|---|---|
| `attendance.RecordsEvaluated` | Session ended and evaluated; late evidence lifted a record to `VERIFIED` |
| `attendance.RecordReviewed` | Instructor approved or rejected a record |
| `scheduling.SessionCancelled` | Session cancelled; sent only if the session was pushed before |

Events only mark the session as dirty; a dispatcher sends one snapshot per session (§6). Sessions whose course is not linked to a SIS section are never sent.

## 6. PRUVISION delivery rules

- One `SisPush` row per session: `dirty`, `revision`, `attempts`, `nextAttemptAt`, `status` (`PENDING`, `DELIVERED`, `FAILED`).
- The dispatcher runs every `SIS_PUSH_MS` (15 s). It builds the snapshot when sending, so 30 review decisions in a minute become one request.
- If a new change arrives while a request is in flight, the row stays dirty and is sent again.
- Back-off for retryable errors: 1 min, doubling, at most 6 h; after 20 attempts the push is `FAILED`. Failed pushes are listed in the panel and can be retried.
- Records whose student was anonymised by retention (NFR-L1) are left out and noted as an issue.

## 7. Synchronisation rules (PRUVISION)

A run covers every linked term of the connection. It is started daily at `syncHourLocal` (institution time zone) or by the admin ("Sync now"). Only one run per connection is active at a time.

1. Read `GET /terms/{year}/{semester}/sections` for every linked term, all pages.
2. People: instructors and students are written through `MemberImport.upsert`, so new people get the UC-11 invitation. An existing member whose member number differs from `studentNo` is skipped with an issue.
3. Sections: unlinked sections create a course; linked ones update title, department and instructors (a merged course has the instructors of all its sections). A section that disappeared is unlinked; its course is archived if it never had a session, otherwise an issue is written.
4. Enrolments: per course, students that are new are enrolled and students no longer listed (or `DROPPED`) are withdrawn.
5. **Mass-removal guard.** If a run would withdraw more than 20 % of the linked enrolments, it writes nothing and stops as `NEEDS_CONFIRMATION`. The admin confirms it in the panel.
6. Each course is written in its own transaction. The run ends with counts, issues and an audit entry `SIS_SYNC_COMPLETED`.

The CSV/JSON import (§7.6 of `api-design.md`) keeps its add-only meaning. Withdrawals and instructor removal happen only here, and only for linked courses.

## 8. EduMetrics storage

| Table | Key | Columns |
|---|---|---|
| `integration_client` | `id` | `name`, `keyHash`, `keyPrefix`, `scopes`, `createdAt`, `lastUsedAt`, `revokedAt` |
| `attendance_session` | `pvSessionId` | `revision`, `startsAt`, `endsAt`, `state`, `masterType`, `roomName`, `receivedAt` |
| `attendance_session_section` | `(pvSessionId, courseCode, semester, year, sectionId)` | FK to `offeredcourse` and to `attendance_session`, both `ON DELETE CASCADE` |
| `attendance_record` | `(pvSessionId, studentNo)` | `sectionId`, `status`, `pvStatus`, `decidedAt`; FK to `attendance_session` only, so a deleted enrolment does not erase past attendance |

The instructor reads the result in the course page's **Attendance** tab (`GET /auth/me/courses/:code/:sem/:year/:sec/attendance`, same object rules as the rest of the course page).
