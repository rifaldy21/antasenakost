# Deploy ke satu VPS (Docker Compose + Nginx)

Panduan memasang Antasena Smart Kost di **satu VPS**: database, object storage, API, dan frontend berjalan di server yang sama. Untuk arsitektur dengan layanan terkelola (database/S3 penyedia cloud), lihat [menjalankan-dan-deploy.md](menjalankan-dan-deploy.md) bagian B. Jadwal hari-H dan rollback ada di [go-live-runbook.md](go-live-runbook.md).

File yang dipakai ada di folder [`deploy/vps/`](../deploy/vps/):

| File | Isi |
|---|---|
| `docker-compose.yml` | PostgreSQL 16, SeaweedFS (S3), API, frontend, dan tugas migrasi |
| `init-env.sh` | Membuat `.env` & `.env.api` dan mengisi domain, kunci acak, VAPID, serta SMTP |
| `.env.example` → `.env` | Domain, password database, kredensial storage, `JWT_SECRET` |
| `.env.api.example` → `.env.api` | Pengaturan API lainnya (kunci NIK, SMTP, VAPID, batas login) |
| `nginx/antasena.conf` | Reverse proxy HTTPS untuk tiga domain |
| `backup.sh` | Backup harian database + file, retensi 30 hari |

## 1. Gambaran

```
Internet ──443──▶ Nginx (host)
                   ├─ app.domainanda.id   → 127.0.0.1:3000  web (Next.js)
                   ├─ api.domainanda.id   → 127.0.0.1:4000  api (NestJS)
                   └─ files.domainanda.id → 127.0.0.1:8333  storage (SeaweedFS S3)
                                                 postgres (hanya jaringan Docker internal)
```

- Hanya port **22, 80, 443** yang dibuka ke internet. Port aplikasi terikat ke `127.0.0.1`, dan PostgreSQL sama sekali tidak dibuka ke host.
- Browser mengunggah file langsung ke `files.` lewat presigned URL. API memakai alamat yang sama (tanda tangan URL terikat ke host), dan di dalam container alamat itu diarahkan ke Nginx host (`extra_hosts: host-gateway`).
- CORS storage dibatasi di Nginx: hanya `https://app.domainanda.id` yang boleh. Bawaan SeaweedFS menerima origin apa pun.

## 2. Spesifikasi VPS

| | Minimal | Disarankan |
|---|---|---|
| CPU / RAM | 2 vCPU / 2 GB | 2 vCPU / 4 GB |
| Disk | 40 GB SSD | 80 GB SSD (foto + backup 30 hari) |
| OS | Ubuntu 22.04 / 24.04 LTS | |
| Lokasi | Jakarta (data pribadi penghuni tetap di Indonesia) | |

Build image frontend butuh RAM cukup besar. Di VPS 2 GB, aktifkan swap 2 GB dulu (langkah 3).

## 3. Siapkan server (sekali)

Jalankan sebagai user dengan `sudo`:

```bash
# Paket dasar, firewall, swap
sudo apt update && sudo apt -y upgrade
sudo apt -y install nginx certbot git ufw
sudo ufw allow OpenSSH && sudo ufw allow 'Nginx Full' && sudo ufw enable
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab

# Docker Engine + Compose plugin (skrip resmi Docker)
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker "$USER"    # keluar lalu masuk SSH lagi

# Zona waktu server
sudo timedatectl set-timezone Asia/Jakarta
```

Keamanan SSH yang disarankan: masuk dengan SSH key, lalu di `/etc/ssh/sshd_config` set `PasswordAuthentication no` dan `PermitRootLogin no`, kemudian `sudo systemctl restart ssh`. Pertimbangkan `sudo apt install fail2ban unattended-upgrades`.

> **Docker dan ufw.** Docker menulis aturan iptables sendiri dan bisa melewati ufw untuk port yang di-*publish*. Karena itu semua port di `docker-compose.yml` sengaja diikat ke `127.0.0.1`. Jangan ubah menjadi `0.0.0.0` atau `"3000:3000"`.

## 4. DNS

Buat tiga A record ke IP VPS: `app`, `api`, `files` (mis. `app.domainanda.id`). Tunggu sampai `ping app.domainanda.id` menjawab IP VPS sebelum mengambil sertifikat.

## 5. Ambil kode & isi konfigurasi

```bash
sudo mkdir -p /opt/antasenakost && sudo chown "$USER" /opt/antasenakost
git clone -b main https://github.com/<akun>/antasenakost.git /opt/antasenakost
cd /opt/antasenakost/deploy/vps
./init-env.sh domainanda.id      # ganti dengan domain induk Anda
```

`init-env.sh` membuat `.env` dan `.env.api` dari template, lalu mengisi otomatis:

- domain `app.`, `api.`, `files.`, dan `COOKIE_DOMAIN`;
- semua password dan kunci acak (`POSTGRES_PASSWORD`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `JWT_SECRET`, `PII_ENCRYPTION_KEY`, `PII_HASH_KEY`);
- pasangan kunci VAPID (lewat Docker);
- akun Gmail pengirim: ditanyakan di terminal, App Password tidak tampil saat diketik.

Nilai yang sudah terisi **tidak pernah ditimpa**, jadi skrip aman dijalankan ulang (mis. untuk melengkapi SMTP yang dilewati). Kedua file hanya bisa dibaca pemiliknya (`chmod 600`).

Rincian bila ingin mengisi manual. Isi `.env`:

| Variabel | Cara mengisi |
|---|---|
| `APP_DOMAIN`, `API_DOMAIN`, `FILES_DOMAIN` | Domain dari langkah 4 (tanpa `https://`) |
| `POSTGRES_PASSWORD` | `openssl rand -hex 24` |
| `S3_ACCESS_KEY` | `openssl rand -hex 12` |
| `S3_SECRET_KEY` | `openssl rand -hex 24` |
| `JWT_SECRET` | `openssl rand -hex 32` |
| `TAG` | Nomor rilis, mis. `1.3.0` |

Isi `.env.api`:

| Variabel | Cara mengisi |
|---|---|
| `COOKIE_DOMAIN` | Domain induk diawali titik, mis. `.domainanda.id`. **Wajib**, agar sesi dari `api.` terbaca di `app.`. |
| `PII_ENCRYPTION_KEY`, `PII_HASH_KEY` | `openssl rand -base64 32`, dua kali (nilainya harus berbeda) |
| `SMTP_*` | Akun email pengirim. Gmail: aktifkan verifikasi 2 langkah, buat *App Password*, isi `SMTP_USER`/`SMTP_PASS`. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | `docker run --rm node:20-alpine npx -y web-push generate-vapid-keys` |

**Simpan isi `.env` dan `.env.api` di password manager.** Tanpa `PII_ENCRYPTION_KEY` yang sama, NIK di database maupun backup tidak bisa dibaca lagi.

## 6. Sertifikat HTTPS & Nginx

```bash
# 1. Ambil satu sertifikat untuk ketiga domain (Nginx dihentikan sebentar agar port 80 bebas).
#    Hook membuat perpanjangan otomatis (certbot.timer) ikut menghentikan & menyalakan Nginx.
sudo certbot certonly --standalone \
  -d app.domainanda.id -d api.domainanda.id -d files.domainanda.id \
  --pre-hook 'systemctl stop nginx' --post-hook 'systemctl start nginx' \
  -m email-admin@domainanda.id --agree-tos -n

# 2. Pasang konfigurasi dengan domain Anda
APP=app.domainanda.id API=api.domainanda.id FILES=files.domainanda.id
sed -e "s/app.domainanda.id/$APP/g; s/api.domainanda.id/$API/g; s/files.domainanda.id/$FILES/g" \
  nginx/antasena.conf | sudo tee /etc/nginx/conf.d/antasena.conf >/dev/null
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx

# 3. Uji perpanjangan
sudo certbot renew --dry-run
```

Nama folder sertifikat mengikuti domain pertama (`-d app...`). Bila berbeda, sesuaikan baris `ssl_certificate` di `/etc/nginx/conf.d/antasena.conf`.

## 7. Build, migrasi, jalankan

```bash
cd /opt/antasenakost/deploy/vps
docker compose build                   # ±5–10 menit pertama kali
docker compose up -d postgres storage
docker compose run --rm migrate        # membuat tabel + peran bawaan
docker compose up -d
docker compose ps                      # semua "running"; api "healthy" setelah ±30 detik
```

Buat bucket storage (sekali). Backend tidak membuat bucket di produksi:

```bash
docker compose exec storage sh -c 'echo "s3.bucket.create -name antasena-files" | weed shell'
```

Buat akun **Super Admin pertama** (sekali). Password diketik saat diminta, tidak tampil di layar:

```bash
docker compose run --rm api node prisma/create-superadmin.js "Nama Admin" admin@domainanda.id
```

Skrip menolak berjalan bila sudah ada Super Admin aktif. Akun pengelola lain dibuat dari **Pengaturan → Pengguna & Akses**.

## 8. Backup harian

```bash
chmod +x /opt/antasenakost/deploy/vps/backup.sh
sudo /opt/antasenakost/deploy/vps/backup.sh          # uji sekali
sudo crontab -e
# tambahkan:
30 2 * * * /opt/antasenakost/deploy/vps/backup.sh >> /var/log/antasena-backup.log 2>&1
```

- Hasil di `/var/backups/antasena/` (hanya bisa dibaca root): `db-*.dump` dan `files-*.tar.gz`, disimpan 30 hari.
- Storage dihentikan ±1 menit saat backup file (dini hari) agar salinannya konsisten.
- **Backup di disk VPS yang sama tidak menolong bila VPS rusak atau hilang.** Salin ke luar VPS, mis. dengan [rclone](https://rclone.org) ke Cloudflare R2 / Backblaze B2, lalu isi `OFFSITE_CMD` di cron:
  `30 2 * * * OFFSITE_CMD='rclone copy /var/backups/antasena r2:antasena-backup --max-age 25h' /opt/antasenakost/deploy/vps/backup.sh >> /var/log/antasena-backup.log 2>&1`

Pemulihan:

```bash
cd /opt/antasenakost/deploy/vps
# Database (ke database kosong; lihat juga docs/backup-restore.md)
docker compose exec -T postgres pg_restore -U antasena -d antasena --clean --if-exists < /var/backups/antasena/db-YYYYMMDD-HHMM.dump
# File
docker compose stop storage
docker compose run --rm -T --no-deps --entrypoint sh storage -c 'rm -rf /data/* /data/.[!.]* && tar -C /data -xzf -' < /var/backups/antasena/files-YYYYMMDD-HHMM.tar.gz
docker compose start storage
```

## 9. Smoke test

| Cek | Hasil yang diharapkan |
|---|---|
| `curl -I https://api.domainanda.id/api/v1/health` | `200` |
| `curl -sI https://app.domainanda.id/login \| grep -i content-security` | Header CSP memuat `https://files.domainanda.id` |
| `curl -s -o /dev/null -w '%{http_code}' https://files.domainanda.id/antasena-files/` | `403` (bucket privat) |
| Dari luar VPS: `nc -zv <IP-VPS> 5432 3000 4000 8333` | Semua **ditolak/timeout** |
| Masuk sebagai Super Admin, tambah properti & unggah foto kamar | Foto tampil (CORS & storage benar) |
| Lupa password dengan email Anda | Email reset diterima |
| Halaman `/kost` tanpa login | Katalog & foto tampil |

## 10. Rilis versi baru

```bash
cd /opt/antasenakost && git pull
cd deploy/vps
sudo ./backup.sh                                   # backup dulu
sed -i 's/^TAG=.*/TAG=1.3.1/' .env                 # tag baru, tag lama tetap ada untuk rollback
docker compose build
docker compose run --rm migrate
docker compose up -d
docker image prune -f
```

Rollback: kembalikan `TAG` ke versi sebelumnya lalu `docker compose up -d`. Migrasi Prisma tidak punya *down*: rilis hanya boleh menambah kolom/tabel (lihat [go-live-runbook.md](go-live-runbook.md) bagian 5).

## 11. Masalah umum

| Gejala | Penyebab |
|---|---|
| Login berhasil tapi langsung kembali ke halaman masuk | `COOKIE_DOMAIN` kosong/salah, atau `JWT_SECRET` API dan web berbeda (keduanya dari `.env`). |
| Foto tidak tampil / unggah gagal, console menyebut *Content Security Policy* | `FILES_DOMAIN` berubah setelah build. Build ulang `web`. |
| Unggah gagal dengan error CORS | Origin di `map $http_origin` pada konfigurasi Nginx tidak sama persis dengan `https://APP_DOMAIN`. |
| Konfirmasi unggah `409 FILE_NOT_UPLOADED` | Bucket belum dibuat (langkah 7) atau API tidak bisa menjangkau `files.` (cek `docker compose logs api`). |
| Semua orang terkena batas login bersamaan | Header `X-Forwarded-For` tidak diteruskan Nginx; pastikan memakai `nginx/antasena.conf`. |
| `docker compose build` mati di tengah (*killed*) | RAM kurang; aktifkan swap (langkah 3). |
