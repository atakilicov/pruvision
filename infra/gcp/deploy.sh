#!/bin/bash
# Builds the API and the web panel on this Mac and replaces them on the demo VM
# (e2-micro "pruvision", us-central1-a; README.md).
# Pending Prisma migrations are applied through an SSH tunnel before the restart.
# The VM keeps its own /etc/pruvision/api.env, database and broker files.
#
#   sh infra/gcp/deploy.sh            API + panel
#   sh infra/gcp/deploy.sh api        API only
#   sh infra/gcp/deploy.sh web        panel only
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/../.." && pwd)
WHAT=${1:-all}
# GCP_ACCOUNT and GCP_PROJECT come from infra/gcp/local.env (not in git) or the environment.
if [ -f "$ROOT/infra/gcp/local.env" ]; then . "$ROOT/infra/gcp/local.env"; fi
export CLOUDSDK_CORE_ACCOUNT=${GCP_ACCOUNT:?set GCP_ACCOUNT in infra/gcp/local.env}
export CLOUDSDK_CORE_PROJECT=${GCP_PROJECT:?set GCP_PROJECT in infra/gcp/local.env}
ZONE=us-central1-a
VM=pruvision
OUT=$(mktemp -d)
trap 'rm -rf "$OUT"' EXIT
ssh_vm() { gcloud compute ssh "$VM" --zone=$ZONE --quiet "$@"; }

if [ "$WHAT" != web ]; then
  echo "▸ API: build"
  (cd "$ROOT/apps/api" && pnpm -s exec prisma generate >/dev/null && pnpm -s build)
  pnpm --dir "$ROOT" --filter @pruvision/api deploy --prod --legacy "$OUT/api" >/dev/null
  rm -rf "$OUT/api/dist" "$OUT/api/src" "$OUT/api/test"
  cp -R "$ROOT/apps/api/dist" "$OUT/api/dist"
  COPYFILE_DISABLE=1 tar -czf "$OUT/api.tgz" -C "$OUT" api
fi
if [ "$WHAT" != api ]; then
  echo "▸ Panel: build"
  (cd "$ROOT/apps/web" && pnpm -s build >/dev/null)
  cp -R "$ROOT/apps/web/.next/standalone" "$OUT/web"
  cp -R "$ROOT/apps/web/.next/static" "$OUT/web/apps/web/.next/static"
  cp -R "$ROOT/apps/web/public" "$OUT/web/apps/web/public"
  COPYFILE_DISABLE=1 tar -czf "$OUT/web.tgz" -C "$OUT" web
fi

echo "▸ Upload"
ssh_vm --command='rm -rf /tmp/pv-deploy && mkdir -p /tmp/pv-deploy'
gcloud compute scp --zone=$ZONE --quiet "$OUT"/*.tgz "$VM:/tmp/pv-deploy/"

if [ "$WHAT" != web ]; then
  echo "▸ Migrations (SSH tunnel to the VM's PostgreSQL)"
  URL=$(ssh_vm --command='sudo grep ^DATABASE_URL= /etc/pruvision/api.env | cut -d= -f2-')
  URL=${URL/127.0.0.1:5432/127.0.0.1:15432}
  ssh_vm -- -N -L 15432:127.0.0.1:5432 &
  TUNNEL=$!
  sleep 6
  (cd "$ROOT/apps/api" && DATABASE_URL="$URL" pnpm -s exec prisma migrate deploy) || { kill $TUNNEL; exit 1; }
  kill $TUNNEL
fi

echo "▸ Restart"
ssh_vm --command='set -e; cd /tmp/pv-deploy
for part in api web; do
  if [ -f $part.tgz ]; then
    sudo rm -rf /opt/pruvision/$part
    sudo tar -xzf $part.tgz -C /opt/pruvision 2>/dev/null
    sudo chown -R pruvision:pruvision /opt/pruvision/$part
    sudo systemctl restart pruvision-$part
  fi
done
rm -rf /tmp/pv-deploy'
sleep 8
curl -fsS -o /dev/null -w "API %{http_code}\n" -X POST https://api.pruvision.kilicov.dev/api/v1/auth/refresh \
  -H 'content-type: application/json' -d '{"refreshToken":"x"}' || true
curl -sS -o /dev/null -w "Panel %{http_code}\n" https://pruvision.kilicov.dev/sign-in
