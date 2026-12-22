#!/usr/bin/env bash
# Mencetak konfigurasi Nginx Antasena, diisi domain & port dari .env. Template dipilih otomatis:
#   - nginx/antasena-satu-host.conf bila APP_DOMAIN = API_DOMAIN = FILES_DOMAIN (satu nama host);
#   - nginx/antasena.conf bila ketiganya berbeda (app/api/files terpisah).
# Panduan: docs/deploy-vps.md bagian 6.
#
#   bash nginx-conf.sh > /tmp/antasena.conf   (lalu pasang; perintah lengkap di panduan bagian 6)
#   sudo nginx -t && sudo systemctl reload nginx
set -euo pipefail
cd "$(dirname "$0")"

[ -f .env ] || { echo "deploy/vps/.env belum ada. Jalankan dulu: ./init-env.sh <domain>" >&2; exit 1; }
get() { grep -m1 "^$1=" .env | cut -d= -f2- | tr -d '\r' || true; }

APP_DOMAIN="$(get APP_DOMAIN)"; API_DOMAIN="$(get API_DOMAIN)"; FILES_DOMAIN="$(get FILES_DOMAIN)"
WEB_PORT="$(get WEB_PORT)"; API_PORT="$(get API_PORT)"; STORAGE_PORT="$(get STORAGE_PORT)"
WEB_PORT="${WEB_PORT:-3000}"; API_PORT="${API_PORT:-4000}"; STORAGE_PORT="${STORAGE_PORT:-8333}"
S3_BUCKET="$(get S3_BUCKET)"; S3_BUCKET="${S3_BUCKET:-antasena-files}"
[[ "$S3_BUCKET" =~ ^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$ ]] || { echo "S3_BUCKET tidak sah: $S3_BUCKET" >&2; exit 1; }

for v in APP_DOMAIN API_DOMAIN FILES_DOMAIN; do
  if [ -z "${!v}" ] || [[ "${!v}" == *domainanda.id* ]]; then
    echo "$v di .env belum diisi domain asli." >&2; exit 1
  fi
done

if [ "$APP_DOMAIN" = "$API_DOMAIN" ] && [ "$APP_DOMAIN" = "$FILES_DOMAIN" ]; then
  template=nginx/antasena-satu-host.conf
elif [ "$APP_DOMAIN" != "$API_DOMAIN" ] && [ "$APP_DOMAIN" != "$FILES_DOMAIN" ] && [ "$API_DOMAIN" != "$FILES_DOMAIN" ]; then
  template=nginx/antasena.conf
else
  echo "APP_DOMAIN, API_DOMAIN, FILES_DOMAIN harus sama semua (satu nama host) atau berbeda semua." >&2; exit 1
fi

conf="$(sed -e "s/{{APP_DOMAIN}}/$APP_DOMAIN/g; s/{{API_DOMAIN}}/$API_DOMAIN/g; s/{{FILES_DOMAIN}}/$FILES_DOMAIN/g" \
  -e "s/{{WEB_PORT}}/$WEB_PORT/g; s/{{API_PORT}}/$API_PORT/g; s/{{STORAGE_PORT}}/$STORAGE_PORT/g" \
  -e "s/{{S3_BUCKET}}/$S3_BUCKET/g" "$template")"

# Server yang belum pernah memakai installer certbot-nginx tidak punya file opsi TLS bawaannya:
# ganti dengan pengaturan setara di tingkat server (tidak bentrok dengan nginx.conf distro).
LE=/etc/letsencrypt
if [ ! -f "$LE/options-ssl-nginx.conf" ]; then
  conf="$(printf '%s\n' "$conf" | sed "s#include $LE/options-ssl-nginx.conf;#ssl_protocols TLSv1.2 TLSv1.3; ssl_session_cache shared:SSL_antasena:10m; ssl_session_timeout 1d;#")"
fi
if [ ! -f "$LE/ssl-dhparams.pem" ]; then
  conf="$(printf '%s\n' "$conf" | grep -v "ssl_dhparam $LE/ssl-dhparams.pem;")"
fi

printf '%s\n' "$conf"
