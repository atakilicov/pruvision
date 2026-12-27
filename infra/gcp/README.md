# Demo deployment (Google Cloud, 2 December 2026)

One e2-micro VM (free tier, `us-central1-a`) runs everything without Docker:

| Service | Address | On the VM |
|---|---|---|
| Web panel | https://pruvision.kilicov.dev | `pruvision-web` (Next.js standalone, 127.0.0.1:3001) |
| API | https://api.pruvision.kilicov.dev | `pruvision-api` (Node, 127.0.0.1:3000) |
| MQTT (devices) | mqtts://mqtt.pruvision.kilicov.dev:8883 | Mosquitto, mTLS with the device CA |
| PostgreSQL 16 | 127.0.0.1:5432 only | database `pruvision` |

- GCP: account and project in `infra/gcp/local.env` (`GCP_ACCOUNT=`, `GCP_PROJECT=`; not in git), VM `pruvision`, a static IP, firewall rule `pruvision-web` (80, 443, 8883). 2 GB swap.
- DNS (Cloudflare, `kilicov.dev`): three A records to the IP, **DNS only**. Caddy gets the HTTPS certificates from Let's Encrypt. MQTT cannot go through the Cloudflare proxy.
- Configuration in this folder: `Caddyfile`, `pruvision.conf` (Mosquitto), the two systemd units. The secrets are only on the VM: `/etc/pruvision/api.env` (same JWT, data encryption and device CA keys as the Mac's `apps/api/.env`, so the dev data and the registered device keep working) and `/etc/mosquitto/passwd`.
- The broker certificate (`/etc/mosquitto/certs/server.pem`) is issued by the device CA for `mqtt.pruvision.kilicov.dev`, so devices trust it with the CA they got at registration.
- Start data: a dump of the Mac's dev database (seed people, courses, the device `PM-S3-4B1FC4`).
- Behind Caddy every request comes from 127.0.0.1 and the API does not trust proxy headers yet, so `AUTH_RATE_LIMIT_PER_MINUTE=300` there (the limit is shared by everybody).
- A fresh broker has no retained schedule or config: after a broker reset, resync the devices (W08 → Re-sync) or they stay in CONFIG_SYNC.

Update: `make deploy` (or `sh infra/gcp/deploy.sh api|web`). Logs: `gcloud compute ssh pruvision --zone us-central1-a -- sudo journalctl -u pruvision-api -f`.

Stop paying when idle: `gcloud compute instances stop pruvision --zone us-central1-a` (the static IP still costs a little while the VM is stopped).

Not a production setup: one small VM, no backups, data outside Türkiye (the RAD requires Türkiye for production).
