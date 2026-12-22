#!/usr/bin/env bash
# Membuat deploy/vps/.env dan .env.api: domain, password & kunci acak, VAPID, dan SMTP (Gmail).
# Panduan: docs/deploy-vps.md bagian 5.
#
#   ./init-env.sh domainanda.id
#
# Aman dijalankan ulang: nilai yang SUDAH terisi tidak pernah ditimpa. Mengganti PII_* atau JWT_SECRET
# setelah aplikasi dipakai membuat NIK tidak terbaca lagi dan semua sesi putus, jadi ubah manual
# hanya bila benar-benar paham akibatnya.
set -euo pipefail
cd "$(dirname "$0")"

DOMAIN="${1:-}"
if ! [[ "$DOMAIN" =~ ^([a-z0-9-]+\.)+[a-z]{2,}$ ]]; then
  echo "Pemakaian: $0 <domain-induk>   (contoh: $0 kostanda.id → app.kostanda.id, api.kostanda.id, files.kostanda.id)" >&2
  exit 2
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

echo
echo "Domain & rahasia (.env):"
fill .env APP_DOMAIN "app.$DOMAIN"
fill .env API_DOMAIN "api.$DOMAIN"
fill .env FILES_DOMAIN "files.$DOMAIN"
fill .env POSTGRES_PASSWORD "$(openssl rand -hex 24)"
fill .env S3_ACCESS_KEY "$(openssl rand -hex 12)"
fill .env S3_SECRET_KEY "$(openssl rand -hex 24)"
fill .env JWT_SECRET "$(openssl rand -hex 32)"

echo
echo "Pengaturan API (.env.api):"
fill .env.api COOKIE_DOMAIN ".$DOMAIN"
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
