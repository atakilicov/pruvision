# PRUVISION

Bluetooth Low Energy based periodic attendance verification for universities.
COMP/SOFT 4902–4912 graduation design project, Işık University, by Ata Kılıç (22COMP1035).

A small device in the classroom, or the instructor's phone, broadcasts an identifier that changes with every verification window of a lecture. Students' phones report the identifiers they receive, and the server turns the reports into one attendance record per student. Missing evidence never becomes an absence by itself: the record waits for the instructor's decision.

## Repository

| Folder | Content |
|---|---|
| `apps/api` | Backend: NestJS modular monolith, Prisma, PostgreSQL, MQTT |
| `apps/web` | Web panel: Next.js |
| `apps/mobile` | Student and instructor app: React Native (Expo) with native BLE modules |
| `packages/contracts` | OpenAPI document and the client types generated from it |
| `firmware` | Physical Master: ESP32-S3, ESP-IDF, NimBLE, LVGL |
| `hardware/enclosure` | 3D-printed case (OpenSCAD) |
| `infra` | Mosquitto configuration and the demo server |
| `rad`, `sdd`, `uml`, `ui` | Requirements and design documents, UML models, screen mock-ups |

## Run it

Requirements: Node.js 22 or later, pnpm, and PostgreSQL or Docker.

```sh
make setup   # dependencies, .env and databases
make up      # database, MQTT broker, API on :3000, web panel on :3001
make check   # types, lint, module boundaries and unit tests
```

`make` lists every command. The seed data is fictional. More detail: [`apps/api/README.md`](apps/api/README.md), [`apps/web/README.md`](apps/web/README.md) and [`sdd/`](sdd).

## Third-party work

The project builds on open-source libraries listed in each `package.json` and in `firmware/main/idf_component.yml`. The device display uses the Inter typeface (OFL) and Phosphor icons (MIT).
