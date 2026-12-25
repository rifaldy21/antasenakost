# Deploy ke satu VPS (Docker Compose + Nginx)

Panduan memasang Antasena Smart Kost di **satu VPS**: database, object storage, API, dan frontend berjalan di server yang sama. Untuk arsitektur dengan layanan terkelola (database/S3 penyedia cloud), lihat [menjalankan-dan-deploy.md](menjalankan-dan-deploy.md) bagian B. Jadwal hari-H dan rollback ada di [go-live-runbook.md](go-live-runbook.md).

File yang dipakai ada di folder [`deploy/vps/`](../deploy/vps/):

| File | Isi |
|---|---|
| `docker-compose.yml` | PostgreSQL 16, SeaweedFS (S3), API, frontend, dan tugas migrasi |
| `init-env.sh` | Membuat `.env` & `.env.api` dan mengisi domain, kunci acak, VAPID, serta SMTP |
| `.env.example` → `.env` | Domain, password database, kredensial storage, `JWT_SECRET` |
| `.env.api.example` → `.env.api` | Pengaturan API lainnya (kunci NIK, SMTP, VAPID, batas login) |
| `nginx/antasena-satu-host.conf`, `nginx/antasena.conf` + `nginx-conf.sh` | Template reverse proxy HTTPS (satu nama host / tiga nama host); `nginx-conf.sh` memilih dan mengisinya dari `.env` |
| `backup.sh` | Backup harian database + file, retensi 30 hari |

## 1. Gambaran

Dua susunan, dipilih saat menjalankan `init-env.sh` (langkah 5):

```
Satu nama host (disarankan bila domainnya dipakai bersama aplikasi lain):
Internet ──443──▶ Nginx (host)  antasena.contoh.id
                   ├─ /api/…              → 127.0.0.1:API_PORT      api (NestJS)
                   ├─ /antasena-files/…   → 127.0.0.1:STORAGE_PORT  storage (SeaweedFS S3)
                   └─ /                   → 127.0.0.1:WEB_PORT      web (Next.js)

Tiga nama host:
Internet ──443──▶ Nginx (host)
                   ├─ app.domainanda.id   → 127.0.0.1:WEB_PORT      web (Next.js)
                   ├─ api.domainanda.id   → 127.0.0.1:API_PORT      api (NestJS)
                   └─ files.domainanda.id → 127.0.0.1:STORAGE_PORT  storage (SeaweedFS S3)

postgres: hanya jaringan Docker internal (kedua susunan)
```

- Hanya port **22, 80, 443** yang dibuka ke internet. Port aplikasi terikat ke `127.0.0.1`, dan PostgreSQL sama sekali tidak dibuka ke host.
- **Boleh satu server dengan aplikasi lain.** `init-env.sh` memilih port lokal yang belum dipakai (mulai 3310, 4310, 8333), dan konfigurasi Nginx Antasena hanya berisi blok `server` miliknya sendiri, tanpa pengaturan global yang ikut berlaku ke situs lain.
- Browser mengunggah file langsung ke storage lewat presigned URL yang ditandatangani untuk alamat publik storage. API sendiri menghubungi storage lewat jaringan Docker (`S3_INTERNAL_ENDPOINT=http://storage:8333`), tidak lewat Nginx.
- Susunan tiga nama: CORS storage dibatasi di Nginx, hanya `https://app.domainanda.id` yang boleh (bawaan SeaweedFS menerima origin apa pun). Susunan satu nama: tidak ada CORS sama sekali, semua satu asal.

## 2. Spesifikasi VPS

| | Minimal | Disarankan |
|---|---|---|
| CPU / RAM | 2 vCPU / 2 GB | 2 vCPU / 4 GB |
| Disk | 40 GB SSD | 80 GB SSD (foto + backup 30 hari) |
| OS | Ubuntu 22.04 / 24.04 LTS, atau keluarga RHEL 8/9 (Rocky, AlmaLinux, CentOS Stream) | |
| Lokasi | Jakarta (data pribadi penghuni tetap di Indonesia) | |

Build image frontend butuh RAM cukup besar. Di VPS 2 GB, aktifkan swap 2 GB dulu (langkah 3).

## 3. Siapkan server (sekali)

Cek dulu apa yang sudah ada. Jalankan dan simpan hasilnya:

```bash
cat /etc/os-release | head -3                 # distro
nginx -v; certbot --version                   # Nginx & certbot yang sudah terpasang
docker --version; docker compose version      # Docker yang sudah terpasang
sudo ss -ltnp | grep -E ':(80|443|3[0-9]{3}|4[0-9]{3}|8[0-9]{3}|5432) '   # port yang sudah dipakai
swapon --show; free -h; df -h /
getenforce 2>/dev/null                        # RHEL: status SELinux
```

### 3a. Server yang sudah menjalankan aplikasi lain

Ikuti bagian ini bila server sudah melayani situs lain (mis. Nginx + certbot untuk domain lain). **Jangan** menjalankan perintah 3b yang mengubah firewall, upgrade semua paket, atau membuat swap tanpa memeriksa dulu.

| Hal | Yang dilakukan |
|---|---|
| Nginx & certbot | Pakai yang sudah ada. Pastikan plugin nginx certbot terpasang: `certbot plugins` menampilkan `nginx` (RHEL: paket `python3-certbot-nginx` dari EPEL; Ubuntu: `python3-certbot-nginx`). |
| Firewall | Port 80/443 biasanya sudah terbuka untuk situs lain; tidak perlu diubah. Cek: `sudo firewall-cmd --list-services` (RHEL) atau `sudo ufw status` (Ubuntu). |
| Port | Tidak perlu dipilih manual: `init-env.sh` (langkah 5) melewati port yang sudah dipakai. |
| Docker | Bila belum ada, pasang Docker Engine + Compose plugin (perintah di bawah). Di RHEL, `podman` bawaan bisa bentrok dengan paket Docker: **pastikan dulu aplikasi lain tidak memakai podman** sebelum menghapusnya. |
| SELinux (RHEL) | Nginx perlu izin meneruskan request ke port lokal. Biasanya sudah aktif bila situs lain memakai `proxy_pass`: `getsebool httpd_can_network_connect` harus `on`. Bila `off`: `sudo setsebool -P httpd_can_network_connect 1`. |
| Swap | Hanya bila RAM < 4 GB **dan** `swapon --show` kosong (lihat 3b). |

Docker di keluarga RHEL (Rocky/Alma/CentOS):

```bash
sudo dnf -y install dnf-plugins-core
sudo dnf config-manager --add-repo https://download.docker.com/linux/centos/docker-ce.repo
sudo dnf -y install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo systemctl enable --now docker
sudo usermod -aG docker "$USER"    # keluar lalu masuk SSH lagi
```

### 3b. Server baru (kosong), Ubuntu

```bash
# Paket dasar, firewall, swap
sudo apt update && sudo apt -y upgrade
sudo apt -y install nginx certbot python3-certbot-nginx git ufw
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

> **Docker dan firewall.** Docker menulis aturan iptables sendiri dan bisa melewati ufw/firewalld untuk port yang di-*publish*. Karena itu semua port di `docker-compose.yml` sengaja diikat ke `127.0.0.1`. Jangan ubah menjadi `0.0.0.0` atau `"3000:3000"`.

## 4. DNS

Buat A record ke IP publik server. Tiga susunan yang didukung:

| Susunan | A record | Aplikasi | API | Storage | Cookie sesi |
|---|---|---|---|---|---|
| **Satu nama host** (disarankan untuk domain bersama) | 1: `antasena.infidata.co.id` | `https://antasena.infidata.co.id` | `…/api` | `…/antasena-files` | hanya host itu |
| Domain sendiri | 3 | `app.kostanda.id` | `api.kostanda.id` | `files.kostanda.id` | `.kostanda.id` |
| Tiga nama di domain bersama | 3 | `antasena.infidata.co.id` | `api.antasena.infidata.co.id` | `files.antasena.infidata.co.id` | `.antasena.infidata.co.id` |

Keamanan susunan satu nama setara atau lebih baik:

- Cookie login *host-only* (`COOKIE_DOMAIN` kosong): tidak terkirim ke subdomain mana pun, termasuk aplikasi lain di domain yang sama.
- Tidak ada CORS: API dan storage hanya dipakai dari asal yang sama.
- File unggahan disajikan dari host aplikasi, jadi Nginx menambahkan `Content-Security-Policy: sandbox` dan `nosniff` pada setiap respons storage (kecuali PDF, agar penampil PDF browser tetap jalan). File yang menyamar pun tidak bisa menjalankan script di asal aplikasi. Ini lapisan tambahan: API sudah menolak tipe selain gambar/video/PDF, memeriksa isi file (magic bytes), dan mengunci `Content-Type` di presigned URL.

- **Jangan pakai garis bawah (`_`)** di nama host, mis. `antasena_api`: tidak sah untuk nama host dan ditolak Let's Encrypt. Pakai subdomain atau tanda hubung.
- **Bila domainnya dipakai bersama aplikasi lain**, jadikan API dan storage subdomain dari host aplikasi (baris kedua). Cookie login berlaku untuk induk bersama host aplikasi dan API. Dengan nama setingkat (`antasena.` dan `antasena-api.`), induknya menjadi `.infidata.co.id`, sehingga token login Antasena ikut terkirim ke semua subdomain lain, termasuk aplikasi lain di domain itu.

Tunggu sampai semua nama menjawab IP server (`dig +short antasena.infidata.co.id` atau `ping`) sebelum mengambil sertifikat.

## 5. Ambil kode & isi konfigurasi

```bash
sudo mkdir -p /opt/antasenakost && sudo chown "$USER" /opt/antasenakost
git clone -b main https://github.com/<akun>/antasenakost.git /opt/antasenakost
cd /opt/antasenakost/deploy/vps
./init-env.sh --satu-host antasena.infidata.co.id   # satu nama host
# atau susunan app./api./files.<domain>:
./init-env.sh kostanda.id
# atau tiga nama host sendiri (aplikasi, API, storage):
./init-env.sh antasena.infidata.co.id api.antasena.infidata.co.id files.antasena.infidata.co.id
```

`init-env.sh` membuat `.env` dan `.env.api` dari template, lalu mengisi otomatis:

- nama host (`APP_DOMAIN`, `API_DOMAIN`, `FILES_DOMAIN`; pada satu nama host ketiganya sama) dan `COOKIE_DOMAIN` (kosong pada satu nama host; selain itu induk bersama host aplikasi & API). Nama ber-`_` ditolak;
- port lokal yang belum dipakai (`WEB_PORT`, `API_PORT`, `STORAGE_PORT`);
- semua password dan kunci acak (`POSTGRES_PASSWORD`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `JWT_SECRET`, `PII_ENCRYPTION_KEY`, `PII_HASH_KEY`);
- pasangan kunci VAPID (lewat Docker);
- akun Gmail pengirim: ditanyakan di terminal, App Password tidak tampil saat diketik.

Nilai yang sudah terisi **tidak pernah ditimpa**, jadi skrip aman dijalankan ulang (mis. untuk melengkapi SMTP yang dilewati). Kedua file hanya bisa dibaca pemiliknya (`chmod 600`).

Rincian bila ingin mengisi manual. Isi `.env`:

| Variabel | Cara mengisi |
|---|---|
| `APP_DOMAIN`, `API_DOMAIN`, `FILES_DOMAIN` | Domain dari langkah 4 (tanpa `https://`). Satu nama host: ketiganya diisi nama yang sama. |
| `POSTGRES_PASSWORD` | `openssl rand -hex 24` |
| `S3_ACCESS_KEY` | `openssl rand -hex 12` |
| `S3_SECRET_KEY` | `openssl rand -hex 24` |
| `JWT_SECRET` | `openssl rand -hex 32` |
| `TAG` | Nomor rilis, mis. `1.3.0` |

Isi `.env.api`:

| Variabel | Cara mengisi |
|---|---|
| `COOKIE_DOMAIN` | Satu nama host: **kosongkan**. Tiga nama host: domain induk diawali titik, mis. `.domainanda.id` (wajib, agar sesi dari `api.` terbaca di `app.`). |
| `PII_ENCRYPTION_KEY`, `PII_HASH_KEY` | `openssl rand -base64 32`, dua kali (nilainya harus berbeda) |
| `SMTP_*` | Akun email pengirim. Gmail: aktifkan verifikasi 2 langkah, buat *App Password*, isi `SMTP_USER`/`SMTP_PASS`. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | `docker run --rm node:20-alpine npx -y web-push generate-vapid-keys` |

**Simpan isi `.env` dan `.env.api` di password manager.** Tanpa `PII_ENCRYPTION_KEY` yang sama, NIK di database maupun backup tidak bisa dibaca lagi.

## 6. Sertifikat HTTPS & Nginx

Tidak menghentikan Nginx dan tidak mengubah konfigurasi situs lain. Dari folder `deploy/vps`:

```bash
# 1. Sertifikat Let's Encrypt untuk nama host di .env (plugin nginx: hanya reload, tanpa downtime).
#    Satu nama host cukup satu -d. Perpanjangan otomatis memakai cara yang sama.
eval "$(grep -E '^(APP|API|FILES)_DOMAIN=' .env)"
sudo certbot certonly --nginx --cert-name "$APP_DOMAIN" \
  $(printf -- '-d %s\n' "$APP_DOMAIN" "$API_DOMAIN" "$FILES_DOMAIN" | sort -u) \
  -m email-admin@domainanda.id --agree-tos -n

# 2. Buat konfigurasi dari .env (domain & port), pasang, uji. Bila uji gagal, file langsung
#    dihapus lagi agar Nginx tidak tertinggal dengan konfigurasi rusak.
#    File hanya dipasang bila skrip berhasil dan hasilnya tidak kosong.
if bash nginx-conf.sh > /tmp/antasena.conf && [ -s /tmp/antasena.conf ]; then
  sudo install -m 644 /tmp/antasena.conf /etc/nginx/conf.d/antasena.conf
  if sudo nginx -t; then sudo systemctl reload nginx; else sudo rm -f /etc/nginx/conf.d/antasena.conf; echo "GAGAL: konfigurasi dibatalkan"; fi
else echo "GAGAL: nginx-conf.sh error, tidak ada yang dipasang"; fi
rm -f /tmp/antasena.conf

# 3. Uji perpanjangan (mencakup semua sertifikat di server, tidak mengubah apa pun)
sudo certbot renew --dry-run
```

- `nginx-conf.sh` memilih template sendiri: `nginx/antasena-satu-host.conf` bila ketiga domain sama, `nginx/antasena.conf` bila berbeda.
- Konfigurasi Antasena hanya berisi blok `server` untuk domainnya sendiri. Tidak ada pengaturan global, `listen` tanpa opsi tambahan (`http2`, `default_server`), dan site `default` tidak disentuh, sehingga situs lain di server yang sama tidak berubah.
- Bila port di `.env` diubah, buat ulang konfigurasinya dengan perintah langkah 2.
- Log Nginx Antasena terpisah: `/var/log/nginx/antasena_*.log`.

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
| `curl -I https://API_DOMAIN/api/v1/health` | `200` |
| `curl -sI https://APP_DOMAIN/login \| grep -i content-security` | Header CSP memuat `https://FILES_DOMAIN` |
| `curl -s -o /dev/null -w '%{http_code}' https://FILES_DOMAIN/antasena-files/` | `403` (bucket privat) |
| Dari luar VPS: `nc -zv <IP-VPS> 5432 <WEB_PORT> <API_PORT> <STORAGE_PORT>` (lihat `.env`) | Semua **ditolak/timeout** |
| Situs lain di server yang sama | Tetap terbuka normal |
| Masuk sebagai Super Admin, tambah properti & unggah foto kamar | Foto tampil (CORS & storage benar) |
| Lupa password dengan email Anda | Email reset diterima |
| Halaman `/kost` tanpa login | Katalog & foto tampil |

## 10. Rilis versi baru

```bash
cd /opt/antasenakost && git pull
cd deploy/vps
sudo ./backup.sh                                   # backup dulu
grep -q '^TAG=' .env && sed -i 's/^TAG=.*/TAG=1.3.1/' .env || echo 'TAG=1.3.1' >> .env   # tag baru
grep '^TAG=' .env                                  # pastikan tampil TAG=1.3.1
docker compose build
docker compose run --rm migrate
docker compose up -d
docker image prune -f                              # hanya image tanpa tag; versi lama tetap ada
```

Tag di sini adalah tag **image Docker** (`antasena-api`, `antasena-web`) yang di-build di server, bukan tag git. Baris `TAG=` belum ada di `.env` berarti compose memakai `latest`, dan setiap build menimpa image sebelumnya (tidak bisa rollback). Perintah `grep … || echo …` di atas menambahkan baris `TAG=` bila belum ada.

### Pertama kali beralih dari `latest`

Simpan dulu image yang sedang berjalan dengan nama versi sebelum build pertama bertag, agar tetap bisa dipakai untuk rollback:

```bash
cd /opt/antasenakost/deploy/vps
docker tag antasena-api:latest antasena-api:1.0.0
docker tag antasena-web:latest antasena-web:1.0.0
```

Lalu jalankan langkah rilis di atas dengan tag baru (mis. `1.1.0`).

### Melihat tag

```bash
grep '^TAG=' .env                    # tag yang dipakai compose (kosong = latest)
docker compose images                # tag yang benar-benar dipakai container
docker image ls --filter 'reference=antasena-*' \
  --format 'table {{.Repository}}\t{{.Tag}}\t{{.CreatedSince}}\t{{.Size}}'   # semua tag tersimpan
```

Rollback hanya ke tag yang ada untuk **api dan web** sekaligus.

### Rollback

```bash
sed -i 's/^TAG=.*/TAG=1.3.0/' .env && docker compose up -d
```

Migrasi Prisma tidak punya *down*: rilis hanya boleh menambah kolom/tabel, sehingga versi lama tetap jalan di skema baru (lihat [go-live-runbook.md](go-live-runbook.md) bagian 5).

Image lama makan disk; hapus yang sudah tidak perlu, mis. `docker image rm antasena-api:1.0.0 antasena-web:1.0.0`.

## 11. Masalah umum

| Gejala | Penyebab |
|---|---|
| Login berhasil tapi langsung kembali ke halaman masuk | `COOKIE_DOMAIN` salah (satu nama host: harus kosong; tiga nama: induk bersama, mis. `.domainanda.id`), atau `JWT_SECRET` API dan web berbeda (keduanya dari `.env`). |
| Foto tidak tampil / unggah gagal, console menyebut *Content Security Policy* | `FILES_DOMAIN` berubah setelah build. Build ulang `web`. |
| Unggah gagal dengan error CORS | Origin di `map $http_origin` pada konfigurasi Nginx tidak sama persis dengan `https://APP_DOMAIN`. |
| Konfirmasi unggah `409 FILE_NOT_UPLOADED` | Bucket belum dibuat (langkah 7) atau API tidak bisa menjangkau `files.` (cek `docker compose logs api`). |
| Semua orang terkena batas login bersamaan | Header `X-Forwarded-For` tidak diteruskan Nginx; pastikan memakai `nginx/antasena.conf`. |
| `docker compose build` mati di tengah (*killed*) | RAM kurang; aktifkan swap (langkah 3). |
| `docker compose up` gagal: *port is already allocated* | Port di `.env` dipakai aplikasi lain. Ganti `WEB_PORT`/`API_PORT`/`STORAGE_PORT`, lalu `docker compose up -d` dan buat ulang konfigurasi Nginx (langkah 6.2). |
| `502 Bad Gateway` di RHEL padahal container berjalan | SELinux memblokir Nginx: `sudo setsebool -P httpd_can_network_connect 1`. |
| Email (password portal, reset password, undangan) tidak sampai | Lihat `docker compose logs api \| grep -i smtp`. Saat start API mencatat **SMTP siap** atau **SMTP tidak siap: …**. *login SMTP ditolak*: `SMTP_USER`/`SMTP_PASS` salah; Gmail wajib memakai *App Password* (bukan password akun) dengan verifikasi 2 langkah aktif. *tidak bisa terhubung*: banyak penyedia VPS memblokir port keluar 25/465/587; uji dari server dengan `nc -vz smtp.gmail.com 587`, lalu minta penyedia membuka blokir atau pakai layanan SMTP relay (port 2525). Port 465 otomatis memakai SSL. Setelah mengubah `.env.api`, jalankan `docker compose up -d api`, lalu kirim ulang lewat tombol **Kirim password portal** di detail tenant. Cek juga folder spam penerima. |
