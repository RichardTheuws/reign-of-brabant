#!/usr/bin/env bash
# deploy-feedback.sh — de feedback-dienst (server/feedback) als container `rob-feedback` op Hetzner.
#
# Doel: theuws-prod:/srv/apps/rob-feedback (docker compose, eigenaar deploy). Caddy stuurt
# https://reign-of-brabant.nl/api/feedback/* door naar rob-feedback:3007 (blok in de infra-repo:
# ansible/inventories/theuws/sites/reign-of-brabant.caddy).
#
# Het .env met GITHUB_TOKEN staat alleen op de server en wordt door dit script nooit aangeraakt.
# Alleen de gepushte main gaat mee. Gebruik: bash scripts/deploy-feedback.sh
set -euo pipefail

PROJECT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
HZ_HOST=theuws-prod
HZ_DIR=/srv/apps/rob-feedback
HZ_OWNER=deploy
HZ_SRC_DIR="$PROJECT/server/feedback"
HZ_BACKUP_EXCLUDES=""
source "$PROJECT/scripts/deploy-hetzner-lib.sh"

# Eerste keer: de map bestaat nog niet.
ssh -o ConnectTimeout=10 "$HZ_HOST" "sudo install -d -o deploy -g deploy -m 755 $HZ_DIR"

hz_check
hz_require_pushed_main
hz_backup
src=$(hz_export_head)
hz_sync "$src"
rm -rf "$src"
hz_compose up -d --build
hz_wait_container rob-feedback

# Live-controle via de publieke route; de dienst meldt zelf of het token er is.
HZ_WAIT_TRIES=6 hz_wait_http "https://reign-of-brabant.nl/api/feedback/health" '"service":"rob-feedback"'
health=$(curl -s --max-time 20 "https://reign-of-brabant.nl/api/feedback/health")
if [[ "$health" == *'"github":"configured"'* ]]; then
    hz_log "rob-feedback draait en heeft een GitHub-token"
else
    hz_log "LET OP: rob-feedback draait zonder GITHUB_TOKEN (meldingen geven 503). Zet het token in $HZ_DIR/.env"
fi
