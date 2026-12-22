#!/usr/bin/env bash
# Membuat deploy/vps/.env dan .env.api: domain, password & kunci acak, VAPID, dan SMTP (Gmail).
# Panduan: docs/deploy-vps.md bagian 5.
#
#   ./init-env.sh --satu-host antasena.contoh.id   → aplikasi, API (/api), storage di SATU nama host
#   ./init-env.sh kostanda.id                     → app.kostanda.id, api.kostanda.id, files.kostanda.id
#   ./init-env.sh <app> <api> <files>             → tiga nama host sendiri, mis.
#   ./init-env.sh antasena.contoh.id api.antasena.contoh.id files.antasena.contoh.id
#
# Aman dijalankan ulang: nilai yang SUDAH terisi tidak pernah ditimpa. Mengganti PII_* atau JWT_SECRET
# setelah aplikasi dipakai membuat NIK tidak terbaca lagi dan semua sesi putus, jadi ubah manual
# hanya bila benar-benar paham akibatnya.
set -euo pipefail
cd "$(dirname "$0")"

usage() {
  echo "Pemakaian: $0 --satu-host <host>        (satu nama host: aplikasi, /api, storage)" >&2
  echo "      atau $0 <domain-induk>            (app./api./files.<domain-induk>)" >&2
  echo "      atau $0 <app-host> <api-host> <files-host>" >&2
  exit 2
}
HOST_RE='^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$'
check_host() {
  if [[ "$1" == *_* ]]; then
    echo "\"$1\" memakai garis bawah (_): tidak sah untuk nama host dan ditolak Let's Encrypt. Pakai tanda hubung (-) atau subdomain." >&2
    exit 2
  fi
  [[ "$1" =~ $HOST_RE ]] || { echo "\"$1\" bukan nama host yang sah (huruf kecil, angka, tanda hubung, titik)." >&2; exit 2; }
}

SINGLE=0
if [ "${1:-}" = "--satu-host" ]; then
  [ $# -eq 2 ] || usage
  check_host "$2"; SINGLE=1; APP_HOST="$2"; API_HOST="$2"; FILES_HOST="$2"; set -- "$2" "$2" "$2"
fi

case $# in
  1) check_host "$1"; APP_HOST="app.$1"; API_HOST="api.$1"; FILES_HOST="files.$1" ;;
  3) for h in "$@"; do check_host "$h"; done; APP_HOST="$1"; API_HOST="$2"; FILES_HOST="$3" ;;
  *) usage ;;
esac

if [ "$SINGLE" = 1 ]; then
  # Satu nama host: cookie host-only (COOKIE_DOMAIN kosong), tidak terkirim ke subdomain lain.
  COOKIE=""
  DOMAIN="${APP_HOST#*.}"
else
  # Domain cookie sesi = induk bersama terpanjang dari host app & api (cookie dari api. harus terbaca di app.).
  IFS=. read -r -a a <<< "$APP_HOST"; IFS=. read -r -a b <<< "$API_HOST"
  common=""; i=${#a[@]}; j=${#b[@]}
  while [ "$i" -gt 0 ] && [ "$j" -gt 0 ] && [ "${a[$((i-1))]}" = "${b[$((j-1))]}" ]; do
    common="${a[$((i-1))]}${common:+.$common}"; i=$((i-1)); j=$((j-1))
  done
  labels=$(awk -F. '{print NF}' <<< "$common")
  second="${common%%.*}"
  if [ -z "$common" ] || [ "$labels" -lt 2 ] || { [ "$labels" -eq 2 ] && [[ "$second" =~ ^(co|ac|or|go|my|web|sch|net|com|org|biz)$ ]]; }; then
    echo "Host app ($APP_HOST) dan api ($API_HOST) tidak punya domain induk bersama yang bisa dipakai cookie sesi." >&2
    echo "Jadikan keduanya subdomain dari domain yang sama, mis. antasena.contoh.id dan api.antasena.contoh.id." >&2
    exit 2
  fi
  COOKIE=".$common"
  DOMAIN="$common"
fi

command -v openssl >/dev/null || { echo "openssl tidak ditemukan (sudo apt install openssl)" >&2; exit 1; }

umask 077
for f in .env .env.api; do
  if [ ! -f "$f" ]; then
    cp "$f.example" "$f"
    echo "Dibuat $f dari $f.example"
  fi
  chmod 600 "$f"
  # File yang disalin dari Windows berakhiran CRLF: ubah ke LF agar nilai terbaca benar (juga oleh Docker Compose).
  sed -i 's/\r$//' "$f"
done

get() { grep -m1 "^$2=" "$1" | cut -d= -f2- | tr -d '\r' || true; }
# Kosong atau masih nilai contoh dari template.
unset_value() { [ -z "$1" ] || [[ "$1" =~ domainanda\.id|akun@gmail\.com ]]; }
put() { # put <file> <kunci> <nilai>: ganti baris kunci, atau tambahkan bila belum ada
  local file="$1" key="$2" val="$3"
  val="${val//\\/\\\\}"; val="${val//&/\\&}"; val="${val//|/\\|}"
  if grep -q "^$key=" "$file"; then sed -i "s|^$key=.*|$key=$val|" "$file"; else echo "$key=$3" >> "$file"; fi
}
fill() { # fill <file> <kunci> <nilai>: hanya bila belum terisi
  if unset_value "$(get "$1" "$2")"; then put "$1" "$2" "$3"; echo "  ✓ $2"; else echo "  · $2 sudah terisi, tidak diubah"; fi
}

if [ "$SINGLE" = 1 ]; then
  echo "Aplikasi: https://$APP_HOST   API: https://$APP_HOST/api   Storage: https://$APP_HOST/<bucket>"
  echo "Cookie sesi hanya untuk $APP_HOST (tidak terkirim ke subdomain lain)."
else
  echo "Aplikasi: https://$APP_HOST   API: https://$API_HOST   Storage: https://$FILES_HOST"
  echo "Cookie sesi berlaku di $COOKIE: subdomain lain di bawahnya ikut menerima cookie login."
fi
echo
echo "Domain & rahasia (.env):"
fill .env APP_DOMAIN "$APP_HOST"
fill .env API_DOMAIN "$API_HOST"
fill .env FILES_DOMAIN "$FILES_HOST"
fill .env POSTGRES_PASSWORD "$(openssl rand -hex 24)"
fill .env S3_ACCESS_KEY "$(openssl rand -hex 12)"
fill .env S3_SECRET_KEY "$(openssl rand -hex 24)"
fill .env JWT_SECRET "$(openssl rand -hex 32)"

# Port lokal: cari yang belum dipakai aplikasi lain di server (mis. situs lain di 3000/4000).
port_free() { ! command -v ss >/dev/null || [ -z "$(ss -ltnH "( sport = :$1 )" 2>/dev/null)" ]; }
pick_port() { local p="$1"; while ! port_free "$p"; do p=$((p + 1)); done; echo "$p"; }
for pair in WEB_PORT:3310 API_PORT:4310 STORAGE_PORT:8333; do
  key="${pair%%:*}"
  if [ -z "$(get .env "$key")" ]; then
    port="$(pick_port "${pair##*:}")"; put .env "$key" "$port"; echo "  ✓ $key=$port"
  else
    echo "  · $key sudah terisi ($(get .env "$key")), tidak diubah"
  fi
done

echo
echo "Pengaturan API (.env.api):"
if [ "$SINGLE" = 1 ]; then
  # Satu nama host: COOKIE_DOMAIN harus kosong atau sama dengan host (template berisi contoh .domainanda.id).
  cur="$(get .env.api COOKIE_DOMAIN)"
  if unset_value "$cur"; then put .env.api COOKIE_DOMAIN ""; echo "  ✓ COOKIE_DOMAIN (kosong: cookie hanya untuk $APP_HOST)"
  else echo "  · COOKIE_DOMAIN sudah terisi ($cur), tidak diubah"; fi
else
  fill .env.api COOKIE_DOMAIN "$COOKIE"
fi
fill .env.api PII_ENCRYPTION_KEY "$(openssl rand -base64 32)"
pii_hash="$(openssl rand -base64 32)"
[ "$pii_hash" = "$(get .env.api PII_ENCRYPTION_KEY)" ] && pii_hash="$(openssl rand -base64 32)"
fill .env.api PII_HASH_KEY "$pii_hash"
fill .env.api VAPID_SUBJECT "mailto:admin@$DOMAIN"

# VAPID (notifikasi push): sepasang, dibuat bersamaan.
if [ -z "$(get .env.api VAPID_PUBLIC_KEY)" ] || [ -z "$(get .env.api VAPID_PRIVATE_KEY)" ]; then
  vapid=""
  if command -v docker >/dev/null; then
    vapid="$(docker run --rm node:20-alpine npx -y web-push generate-vapid-keys --json 2>/dev/null || true)"
  elif command -v npx >/dev/null; then
    vapid="$(npx -y web-push generate-vapid-keys --json 2>/dev/null || true)"
  fi
  pub="$(printf '%s' "$vapid" | sed -nE 's/.*"publicKey":"([^"]+)".*/\1/p')"
  priv="$(printf '%s' "$vapid" | sed -nE 's/.*"privateKey":"([^"]+)".*/\1/p')"
  if [ -n "$pub" ] && [ -n "$priv" ]; then
    put .env.api VAPID_PUBLIC_KEY "$pub"
    put .env.api VAPID_PRIVATE_KEY "$priv"
    echo "  ✓ VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY"
  else
    echo "  ! VAPID belum dibuat (butuh Docker atau Node.js). Jalankan ulang skrip setelah Docker terpasang."
  fi
else
  echo "  · VAPID sudah terisi, tidak diubah"
fi

# SMTP (Gmail + App Password). Ditanyakan hanya bila masih kosong dan dijalankan di terminal.
echo
echo "Email pengirim (SMTP):"
if [ -n "$(get .env.api SMTP_USER)" ] && [ -n "$(get .env.api SMTP_PASS)" ]; then
  echo "  · SMTP sudah terisi, tidak diubah"
elif [ -t 0 ]; then
  echo "  Pakai akun Gmail dengan Verifikasi 2 Langkah aktif dan App Password (16 huruf)."
  echo "  Kosongkan lalu Enter untuk melewati (isi manual di .env.api nanti)."
  read -r -p "  Alamat Gmail pengirim: " smtp_user
  if [ -n "$smtp_user" ]; then
    read -r -s -p "  App Password (tidak tampil): " smtp_pass; echo
    smtp_pass="${smtp_pass// /}"
    put .env.api SMTP_USER "$smtp_user"
    put .env.api SMTP_PASS "$smtp_pass"
    put .env.api SMTP_FROM "Antasena Smart Kost <$smtp_user>"
    echo "  ✓ SMTP_USER, SMTP_PASS, SMTP_FROM"
  else
    echo "  ! SMTP dilewati: isi SMTP_USER, SMTP_PASS, SMTP_FROM di .env.api sebelum deploy."
  fi
else
  echo "  ! SMTP belum diisi: isi SMTP_USER, SMTP_PASS, SMTP_FROM di .env.api sebelum deploy."
fi

echo
echo "Selesai. File: $(pwd)/.env dan $(pwd)/.env.api (hanya bisa dibaca pemilik)."
echo "PENTING: salin isi kedua file ke password manager sekarang:  cat .env .env.api"
echo "         Tanpa PII_ENCRYPTION_KEY yang sama, NIK di database & backup tidak bisa dibaca lagi."
