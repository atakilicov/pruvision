# PRUVISION development commands. `make` alone lists them.
#
# Database: the local Homebrew PostgreSQL 15 in .local/pgdata (port 54329) once it exists,
# since the dev data lives there; otherwise Docker Compose when Docker is running.
# Force one with DB_MODE=docker|local.

SHELL := /bin/bash
.DEFAULT_GOAL := help

ROOT    := $(abspath $(dir $(lastword $(MAKEFILE_LIST))))
API     := $(ROOT)/apps/api
WEB     := $(ROOT)/apps/web
FW      := $(ROOT)/firmware

DB_MODE ?= $(shell test -d $(ROOT)/.local/pgdata && echo local || { docker info >/dev/null 2>&1 && echo docker || echo local; })

ifeq ($(DB_MODE),docker)
  PG_PORT := 5432
  PG_AUTH := pruvision:pruvision
else
  PG_PORT := 54329
  PG_AUTH := pruvision
endif
PG_BIN   ?= $(shell brew --prefix postgresql@15 2>/dev/null)/bin
PG_DATA  := $(ROOT)/.local/pgdata
# Short socket path: Unix sockets fail beyond ~103 characters.
PG_SOCK  := /tmp/pvpg
DB_BASE  := postgresql://$(PG_AUTH)@localhost:$(PG_PORT)
DB_DEV   := $(DB_BASE)/pruvision?schema=public
DB_TEST  := $(DB_BASE)/pruvision_test?schema=public
DB_E2E   := $(DB_BASE)/pruvision_e2e_web?schema=public
DATABASES := pruvision pruvision_test pruvision_e2e_web

PSQL := PGPASSWORD=pruvision $(PG_BIN)/psql -h localhost -p $(PG_PORT) -U pruvision

# Firmware (ESP-IDF v6.1, Physical Master). The port is found from the ESP32-S3's own USB
# serial unit, so a phone on another usbmodem port is not picked; PORT=/dev/cu.… overrides it.
ESP_PORT := $(shell ioreg -r -c IOUSBHostDevice -l -w0 2>/dev/null | awk '/"USB Product Name" = /{n=$$0} /IOCalloutDevice/ && n ~ /JTAG\/serial debug unit/ {match($$0, /\/dev\/cu\.[^"]*/); print substr($$0, RSTART, RLENGTH); exit}')
PORT ?= $(ESP_PORT)
IDF_ACTIVATE ?= $(HOME)/.espressif/tools/activate_idf_v6.1.sh
# The activation script exits non-zero and defines idf.py as an alias, which a
# non-interactive shell does not expand: ignore its status and call idf.py directly.
IDF := { . $(IDF_ACTIVATE) >/dev/null || true; } && cd $(FW) && "$$IDF_PYTHON_ENV_PATH/bin/python" "$$IDF_PATH/tools/idf.py"

.PHONY: help
help: ## Show the commands
	@echo "PRUVISION  (database: $(DB_MODE), port $(PG_PORT))"
	@awk 'BEGIN {FS = ":.*## "} /^[a-zA-Z0-9_-]+:.*## / {printf "  \033[36m%-14s\033[0m %s\n", $$1, $$2} /^## / {printf "\n\033[1m%s\033[0m\n", substr($$0, 4)}' $(MAKEFILE_LIST)

## Getting started

.PHONY: setup
setup: install env db-up migrate seed ## First run: install, .env files, database, migrations, seed
	@echo "Ready. Start everything with: make up"

.PHONY: install
install: ## pnpm install (also generates the Prisma client)
	pnpm install

.PHONY: env
env: ## Create apps/api/.env and apps/web/.env.local if missing, with a dev device CA
	@test -f $(API)/.env || { cp $(API)/.env.example $(API)/.env && echo "created apps/api/.env"; }
	@test -f $(WEB)/.env.local || { cp $(WEB)/.env.example $(WEB)/.env.local && echo "created apps/web/.env.local"; }
	@grep -q '^DEVICE_CA_CERT_PEM_B64=' $(API)/.env || { \
	  cd $(API) && pnpm -s tsx scripts/create-dev-device-ca.ts >> .env && echo "added a dev device CA to apps/api/.env"; }

## Running

.PHONY: up
up: db-up mqtt-auto ## Database, MQTT broker, then API (:3000) and web panel (:3001); Ctrl-C stops the two
	@trap 'kill 0' INT TERM; \
	  (cd $(API) && DATABASE_URL="$(DB_DEV)" pnpm start:dev) & \
	  (cd $(WEB) && pnpm dev) & \
	  wait

.PHONY: api
api: db-up ## API only, watch mode (:3000, Swagger at /api/docs)
	cd $(API) && DATABASE_URL="$(DB_DEV)" pnpm start:dev

.PHONY: web
web: ## Web panel only (:3001); needs the API
	cd $(WEB) && pnpm dev

.PHONY: down
down: ## Stop everything: API, web panel, database, Docker services (nothing is deleted)
	@pkill -f "$(ROOT)/apps/(api|web)/" && echo "API / panel stopped" || echo "API / panel: not running"
	@for pid in $$(lsof -t -iTCP:3001 -sTCP:LISTEN 2>/dev/null); do \
	  ps -o command= -p $$pid | grep -q '^next-server' && kill $$pid && echo "panel server stopped"; \
	done; true
	@$(MAKE) -s db-down DB_MODE=local
	@if docker info >/dev/null 2>&1; then docker compose stop; else echo "Docker: not running"; fi

.PHONY: status
status: ## What is running: API, panel, databases, broker, Physical Master on USB
	@echo "database mode: $(DB_MODE)"
	@for svc in "API:3000" "Panel:3001" "PostgreSQL (local):54329" "PostgreSQL (Docker):5432" "Redis:6379" "MQTT broker:8883"; do \
	  name="$${svc%:*}"; port="$${svc##*:}"; \
	  if lsof -nP -iTCP:$$port -sTCP:LISTEN >/dev/null 2>&1; then printf "  \033[32m●\033[0m %-22s :%s\n" "$$name" $$port; \
	  else printf "  \033[2m○ %-22s :%s\033[0m\n" "$$name" $$port; fi; \
	done
	@if [ -n "$(ESP_PORT)" ]; then printf "  \033[32m●\033[0m %-22s %s\n" "Physical Master (USB)" "$(ESP_PORT)"; \
	  else printf "  \033[2m○ %-22s not connected\033[0m\n" "Physical Master (USB)"; fi

## Database

.PHONY: db-up
db-up: ## Start PostgreSQL and create the dev, test and e2e databases
ifeq ($(DB_MODE),docker)
	docker compose up -d --wait postgres redis
else
	@if $(PG_BIN)/pg_isready -q -h localhost -p $(PG_PORT); then \
	  echo "PostgreSQL already running on $(PG_PORT)"; \
	else \
	  mkdir -p $(PG_SOCK) $(ROOT)/.local; \
	  if [ ! -d $(PG_DATA) ]; then \
	    LC_ALL=en_US.UTF-8 $(PG_BIN)/initdb -D $(PG_DATA) -U pruvision --auth=trust -E UTF8 >/dev/null; \
	  fi; \
	  LC_ALL=en_US.UTF-8 $(PG_BIN)/pg_ctl -D $(PG_DATA) -l $(ROOT)/.local/postgres.log -w \
	    -o "-p $(PG_PORT) -k $(PG_SOCK) -c listen_addresses=localhost" start; \
	fi
endif
	@for db in $(DATABASES); do \
	  $(PSQL) -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='$$db'" | grep -q 1 || \
	    $(PSQL) -d postgres -qc "CREATE DATABASE $$db" && echo "database $$db ok"; \
	done

.PHONY: db-down
db-down: ## Stop PostgreSQL
ifeq ($(DB_MODE),docker)
	docker compose stop postgres redis
else
	@if [ -d $(PG_DATA) ] && $(PG_BIN)/pg_ctl -D $(PG_DATA) status >/dev/null 2>&1; then \
	  $(PG_BIN)/pg_ctl -D $(PG_DATA) -m fast stop; \
	else echo "No PostgreSQL of this Makefile is running (.local/pgdata)"; fi
endif

.PHONY: migrate
migrate: ## Apply migrations to the dev, test and e2e databases
	@set -o pipefail; for url in "$(DB_DEV)" "$(DB_TEST)" "$(DB_E2E)"; do \
	  printf '%s: ' "$${url%%\?*}"; \
	  (cd $(API) && DATABASE_URL="$$url" pnpm -s prisma migrate deploy 2>&1 | tail -1) || exit 1; \
	done

.PHONY: migration
migration: ## Create a migration from schema changes: make migration NAME=add_x
	@test -n "$(NAME)" || { echo "Usage: make migration NAME=short_name"; exit 1; }
	cd $(API) && dir=prisma/migrations/$$(date -u +%Y%m%d%H%M%S)_$(NAME) && mkdir -p $$dir && \
	  DATABASE_URL="$(DB_DEV)" pnpm -s prisma migrate diff --from-config-datasource \
	    --to-schema prisma/schema --script > $$dir/migration.sql && cat $$dir/migration.sql
	$(MAKE) migrate
	cd $(API) && pnpm -s prisma generate

.PHONY: seed
seed: ## Seed the dev and e2e databases (password for all accounts: Pruvision2026)
	cd $(API) && DATABASE_URL="$(DB_DEV)" pnpm -s prisma db seed
	cd $(API) && DATABASE_URL="$(DB_E2E)" pnpm -s prisma db seed

.PHONY: db-reset
db-reset: ## Drop and recreate the dev database, then migrate and seed (asks first)
	@read -p "Delete all data in the dev database 'pruvision'? [y/N] " ok && [ "$$ok" = y ]
	$(PSQL) -d postgres -qc "DROP DATABASE IF EXISTS pruvision WITH (FORCE)"
	$(PSQL) -d postgres -qc "CREATE DATABASE pruvision"
	cd $(API) && DATABASE_URL="$(DB_DEV)" pnpm -s prisma migrate deploy && DATABASE_URL="$(DB_DEV)" pnpm -s prisma db seed

.PHONY: psql
psql: ## Open psql on the dev database
	$(PSQL) -d pruvision

## MQTT broker (Physical Masters)

.PHONY: certs
certs: env ## Broker TLS certificates from the dev device CA for localhost and the LAN address (more: HOSTS=…)
	cd $(API) && pnpm -s tsx scripts/create-dev-broker-certs.ts $(HOSTS)

.PHONY: mqtt-up
mqtt-up: ## Start Mosquitto (Docker); set MQTT_URL=mqtt://localhost:1883 in apps/api/.env
	docker compose up -d mosquitto

# Part of `make up`: the broker runs in Docker. Without it the API still starts, but the
# Physical Masters cannot connect.
# The broker certificate must name the Mac's LAN address, which changes with the network:
# a missing address is added (broker-cert) and the running broker restarted to load it.
.PHONY: mqtt-auto
mqtt-auto:
	@if ! grep -qE '^MQTT_URL=.+' $(API)/.env 2>/dev/null; then echo "MQTT broker: off (MQTT_URL is empty in apps/api/.env)"; \
	elif docker info >/dev/null 2>&1; then \
	  before=$$(shasum infra/mosquitto/certs/server.pem 2>/dev/null); \
	  $(MAKE) -s broker-cert; \
	  docker compose up -d mosquitto; \
	  if [ "$$before" != "$$(shasum infra/mosquitto/certs/server.pem 2>/dev/null)" ]; then docker compose restart mosquitto; fi; \
	else echo "MQTT broker: Docker is not running, so the Physical Masters cannot connect (start Docker Desktop)"; fi

.PHONY: broker-cert
broker-cert: ## Add the Mac's current LAN address to the broker certificate if it is missing
	@cd $(API) && pnpm -s tsx scripts/create-dev-broker-certs.ts --if-needed

.PHONY: mqtt-logs
mqtt-logs: ## Follow the Mosquitto log
	docker compose logs -f mosquitto

## Checks and tests

.PHONY: check
check: ## API typecheck + lint + module boundaries + unit tests, web typecheck + lint
	pnpm api:check
	pnpm web:check

.PHONY: test
test: ## API unit tests
	cd $(API) && pnpm -s test

.PHONY: test-e2e
test-e2e: ## API e2e tests on pruvision_test
	cd $(API) && DATABASE_URL="$(DB_TEST)" pnpm -s test:e2e

.PHONY: test-web
test-web: build ## Panel e2e (Playwright): builds both apps first
	cd $(WEB) && E2E_DATABASE_URL="$(DB_E2E)" pnpm -s test:e2e

.PHONY: test-all
test-all: check test-e2e test-web ## Everything above

## Build and contracts

.PHONY: build
build: ## Build API and web panel
	cd $(API) && pnpm -s build
	cd $(WEB) && pnpm -s build

.PHONY: contracts
contracts: ## Regenerate packages/contracts from the API (after API changes)
	pnpm -s contracts

.PHONY: web-model
web-model: ## The panel's 3D Physical Master from the enclosure: GLB, display layout, poster (apps/web/public/models)
	cd $(WEB) && OPENSCAD=$(OPENSCAD) node scripts/build-device-model.mjs && node scripts/render-device-poster.mjs

.PHONY: format
format: ## Prettier on API and web sources
	cd $(API) && pnpm -s format
	cd $(WEB) && npx prettier --write src e2e

.PHONY: clean
clean: ## Remove build output (not the database)
	rm -rf $(API)/dist $(API)/tsconfig.build.tsbuildinfo $(WEB)/.next $(WEB)/test-results

## Cloud demo (Google Cloud VM, infra/gcp/README.md)

.PHONY: deploy
deploy: ## Build the API and panel here and replace them on the demo VM (migrations included)
	sh infra/gcp/deploy.sh

## Firmware (ESP-IDF v6.1)

.PHONY: fw-build
fw-build: ## Build the Physical Master firmware
	$(IDF) build

.PHONY: fw-flash
fw-flash: fw-port ## Flash and open the monitor (Ctrl+] closes it); finds the port itself
	$(IDF) -p $(PORT) flash monitor

.PHONY: fw-monitor
fw-monitor: fw-port ## Serial monitor (Ctrl+] closes it); finds the port itself
	$(IDF) -p $(PORT) monitor

# Only one program may hold the port: a monitor left open makes esptool fail with
# "device reports readiness to read but returned no data".
.PHONY: fw-port
fw-port:
	@if [ -z "$(PORT)" ]; then echo "No Physical Master on USB (check the USB-C cable), or pass PORT=/dev/cu.…"; exit 1; fi
	@if [ -n "$(PORT)" ]; then \
	  test -e "$(PORT)" || { echo "$(PORT) not found. Connected ports:"; ls /dev/cu.usbmodem* 2>/dev/null || echo "  none (check the USB-C cable)"; exit 1; }; \
	  if holders=$$(lsof -t "$(PORT)" 2>/dev/null) && [ -n "$$holders" ]; then \
	    echo "$(PORT) is in use by:"; ps -o pid=,command= -p $$(echo $$holders | tr ' ' ',') | cut -c1-120; \
	    echo "Close it first (in a monitor: Ctrl+]), or: kill $$(echo $$holders)"; exit 1; \
	  fi; \
	fi

.PHONY: fw-menuconfig
fw-menuconfig: ## ESP-IDF menuconfig
	$(IDF) menuconfig

## Enclosure (OpenSCAD)

ENCL := $(ROOT)/hardware/enclosure
OPENSCAD ?= openscad

.PHONY: brand
brand: ## Rebuild the brand SVGs and the enclosure's logo shapes from brand/source
	python3 $(ROOT)/brand/tools/build_brand.py

.PHONY: enclosure
enclosure: ## Export the enclosure STLs and preview images (hardware/enclosure)
	cd $(ENCL) && mkdir -p stl preview && \
	  for p in front_print back_print fit_test stand; do $(OPENSCAD) --backend=manifold -o stl/$$p.stl -D "part=\"$$p\"" pruvision_enclosure.scad; done && \
	  for p in assembly exploded; do $(OPENSCAD) -o preview/$$p.png -D "part=\"$$p\"" --imgsize=1200,900 --camera=60,-120,140,0,0,8 --viewall --autocenter --colorscheme=Tomorrow pruvision_enclosure.scad; done && \
	  $(OPENSCAD) -o preview/bottom.png -D 'part="assembly"' --imgsize=1200,900 --camera=0,-160,10,0,0,10 --viewall --autocenter --colorscheme=Tomorrow pruvision_enclosure.scad && \
	  $(OPENSCAD) -o preview/desk.png -D 'part="desk"' -D 'show_components=false' --imgsize=1200,1000 --camera=-150,-190,110,0,8,42 --colorscheme=Tomorrow pruvision_enclosure.scad && \
	  $(OPENSCAD) -o preview/desk_side.png -D 'part="desk"' -D 'show_components=false' --imgsize=1200,1000 --camera=-260,0,45,0,8,42 --projection=o --colorscheme=Tomorrow pruvision_enclosure.scad && \
	  $(OPENSCAD) -o preview/open.png -D 'part="open"' --imgsize=1200,900 --camera=40,-90,130,0,0,10 --viewall --autocenter --colorscheme=Tomorrow pruvision_enclosure.scad && \
	  sh tools/build_layout.sh && \
	  OPENSCAD=$(OPENSCAD) sh tools/build_print_pack.sh && \
	  $(OPENSCAD) --render --backend=manifold -o preview/section.png -D 'part="assembly"' -D 'section_view=true' -D 'show_components=false' --imgsize=1200,900 --camera=30,160,40,0,0,10 --viewall --autocenter --colorscheme=Tomorrow pruvision_enclosure.scad
