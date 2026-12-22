#!/usr/bin/env bash
# Backup harian database + file storage (NFR-07: harian, retensi 30 hari). Panduan: docs/deploy-vps.md bagian 8.
#
# Pasang di cron root (jam 02:30 WIB):
#   30 2 * * * /opt/antasenakost/deploy/vps/backup.sh >> /var/log/antasena-backup.log 2>&1
#
# Hasil: $BACKUP_DIR/db-<waktu>.dump (pg_dump -Fc) dan files-<waktu>.tar.gz (isi SeaweedFS).
# Backup di disk yang sama TIDAK melindungi dari VPS rusak/hilang: salin juga ke luar VPS
# (lihat OFFSITE_CMD di bawah, mis. rclone ke Cloudflare R2 / Backblaze B2).
set -euo pipefail
cd "$(dirname "$0")"

BACKUP_DIR="${BACKUP_DIR:-/var/backups/antasena}"
KEEP_DAYS="${KEEP_DAYS:-30}"
# Contoh: OFFSITE_CMD='rclone copy /var/backups/antasena r2:antasena-backup --max-age 25h'
OFFSITE_CMD="${OFFSITE_CMD:-}"

umask 077
mkdir -p "$BACKUP_DIR"
ts="$(date +%Y%m%d-%H%M)"
log() { echo "[$(date '+%F %T')] $*"; }

log "Mulai backup $ts"

# 1. Database: dump konsisten tanpa menghentikan aplikasi.
docker compose exec -T postgres pg_dump -U antasena -d antasena -Fc > "$BACKUP_DIR/db-$ts.dump.part"
mv "$BACKUP_DIR/db-$ts.dump.part" "$BACKUP_DIR/db-$ts.dump"
log "Database: $(du -h "$BACKUP_DIR/db-$ts.dump" | cut -f1)"

# 2. File: storage dihentikan sebentar (±1 menit dini hari) agar salinan konsisten.
restart_storage() { docker compose start storage >/dev/null; }
trap restart_storage EXIT
docker compose stop storage >/dev/null
docker compose run --rm -T --no-deps --entrypoint tar storage -C /data -czf - . > "$BACKUP_DIR/files-$ts.tar.gz.part"
restart_storage
trap - EXIT
mv "$BACKUP_DIR/files-$ts.tar.gz.part" "$BACKUP_DIR/files-$ts.tar.gz"
log "File: $(du -h "$BACKUP_DIR/files-$ts.tar.gz" | cut -f1)"

# 3. Hapus backup lebih lama dari KEEP_DAYS hari.
find "$BACKUP_DIR" -maxdepth 1 -type f \( -name 'db-*.dump' -o -name 'files-*.tar.gz' -o -name '*.part' \) -mtime +"$KEEP_DAYS" -delete

# 4. Salinan di luar VPS (opsional tapi sangat disarankan).
if [ -n "$OFFSITE_CMD" ]; then
  log "Salin ke luar VPS"
  sh -c "$OFFSITE_CMD"
fi

log "Selesai"
