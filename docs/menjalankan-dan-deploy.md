# Menjalankan & deploy Antasena Smart Kost

Panduan teknis untuk developer dan DevOps: menjalankan aplikasi di komputer lokal, lalu memasangnya di server production. Jadwal hari-H, migrasi data, monitoring, dan rollback ada di [go-live-runbook.md](go-live-runbook.md).

## Gambaran komponen

| Komponen | Folder | Teknologi | Port lokal | Production |
|---|---|---|---|---|
| Frontend (PWA) | root | Next.js 14 | 3000 | `app.antasena.id` |
| Backend API | `backend/` | NestJS 11 + Prisma 6 | 4000 | `api.antasena.id` |
| Database | — | PostgreSQL 16 | 5433 (Docker) | PostgreSQL terkelola |
| Object storage | — | S3-compatible (SeaweedFS di lokal) | 8333 (Docker) | S3 / layanan S3-compatible |
| Email | — | SMTP (Mailpit di lokal) | 1025, UI 8025 | SMTP transaksional |

Browser memanggil API langsung (`NEXT_PUBLIC_API_URL`) dan mengunggah file langsung ke object storage lewat presigned URL. Sesi disimpan di cookie yang dibuat API; frontend hanya memverifikasinya di `middleware.ts` dengan `JWT_SECRET` yang sama.

---

## Bagian A: Menjalankan di lokal

### A1. Prasyarat
- Node.js 20 atau lebih baru (`node -v`)
- Docker Desktop (sudah berjalan)
- Git

### A2. Layanan pendukung
Dari root repository:

```bash
docker compose up -d
docker compose ps          # postgres harus "healthy"
```

| Layanan | Alamat |
|---|---|
| PostgreSQL | `localhost:5433`, user/password/db `antasena` |
| Object storage S3 | `http://localhost:8333` (bucket dibuat otomatis oleh backend) |
| Mailpit | `http://localhost:8025` (semua email undangan & reset password masuk ke sini) |

### A3. Backend

```bash
cd backend
cp .env.example .env
npm install
```

Isi tiga rahasia di `backend/.env`:

```bash
# PII_ENCRYPTION_KEY dan PII_HASH_KEY (jalankan dua kali, nilainya harus berbeda)
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
# JWT_SECRET
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Nilai lain di `.env.example` sudah cocok dengan `docker-compose.yml`. Lalu:

```bash
npm run db:migrate         # buat tabel
npm run db:seed            # data contoh: properti, kamar, tenant, tagihan, keluhan
npm run start:dev          # http://localhost:4000/api/v1
```

Dokumentasi API (Swagger): `http://localhost:4000/docs`. Swagger hanya aktif di luar production.

### A4. Frontend
Di terminal lain, dari root repository:

```bash
cp .env.example .env.local
```

Isi `JWT_SECRET` di `.env.local` dengan nilai **yang sama persis** dengan `backend/.env`. `NEXT_PUBLIC_API_URL` sudah mengarah ke `http://localhost:4000/api/v1`.

```bash
npm install
npm run dev                # http://localhost:3000
```

### A5. Akun demo
Semua akun pengelola dari seed memakai password `demo1234`.

| Peran | Email |
|---|---|
| Super Admin | `admin@antasena.id` |
| Owner | `rina@antasena.id` |
| Staff | `budi@antasena.id`, `lia@antasena.id`, `andi@antasena.id` |

**Penghuni:** pilih **Penghuni** di halaman login, masukkan `081200004410` (John, kamar 101). Dengan `WA_PROVIDER=log`, kode OTP tidak dikirim lewat WhatsApp: kode tampil di log backend dan di respons `/auth/otp/request` (`devCode`).

### A6. Perintah harian

| Tujuan | Backend (`backend/`) | Frontend (root) |
|---|---|---|
| Jalankan | `npm run start:dev` | `npm run dev` |
| Cek tipe | `npm run typecheck` | `npm run typecheck` |
| Lint | `npm run lint` | `npm run lint` |
| Unit test | `npm test` | — |
| E2E test (butuh Docker berjalan) | `npm run test:e2e` | — |
| Kembalikan data contoh | `npm run db:reset` (hapus semua data, migrasi ulang, seed) | — |
| Lihat isi database | `npm run db:studio` | — |
| Perubahan skema | ubah `prisma/schema.prisma`, lalu `npm run db:migrate -- --name nama_perubahan` | — |
| Perubahan endpoint | `npm run openapi:export` | lalu `npm run api:types` |
| Load test | `npm run load:test` (lihat [keamanan-kinerja.md](keamanan-kinerja.md)) | — |

CI ([.github/workflows/ci.yml](../.github/workflows/ci.yml)) menjalankan semua pemeriksaan di atas dan gagal bila `openapi.json` atau `lib/api/schema.d.ts` tidak ikut diperbarui.

### A7. Menguji fitur PWA di lokal
Service worker (offline, pasang aplikasi, Background Sync check-in/out) hanya aktif di build production:

```bash
npm run build
npm start                  # http://localhost:3000
```

`localhost` dianggap aman oleh browser. Untuk menguji dari HP di jaringan yang sama, aplikasi harus dibuka lewat HTTPS (mis. tunnel), karena service worker dan push tidak jalan di `http://192.168.x.x`.

---

## Bagian B: Deploy ke production

> **Deploy di satu VPS** (database, storage, API, dan frontend di server yang sama): ikuti [deploy-vps.md](deploy-vps.md), yang memakai `deploy/vps/docker-compose.yml`. Bagian B di bawah untuk arsitektur dengan database dan bucket S3 terkelola.

### B1. Siapkan infrastruktur

| Kebutuhan | Catatan |
|---|---|
| Server/container host | Untuk backend dan frontend. Region Jakarta disarankan. |
| PostgreSQL 16 terkelola | Backup harian dan point-in-time recovery minimal 7 hari. Simpan `DATABASE_URL`. |
| Bucket S3 **privat** | Isinya KTP, selfie, bukti transfer, kontrak, foto. Backend **tidak** membuat bucket di production. Pasang aturan CORS (B2). |
| SMTP | Untuk undangan dan reset password pengelola. |
| Penyedia WhatsApp | Wajib untuk login penghuni (OTP). Template di [notifikasi.md](notifikasi.md) harus disetujui dulu. |
| Domain + HTTPS | `app.antasena.id` dan `api.antasena.id`. **PWA dan cookie sesi wajib HTTPS.** |

### B2. CORS bucket
Browser mengunggah file langsung ke bucket dengan `POST` dan membukanya lewat URL bertanda tangan. Aturan CORS minimal:

```json
[
  {
    "AllowedOrigins": ["https://app.antasena.id"],
    "AllowedMethods": ["POST", "GET"],
    "AllowedHeaders": ["*"],
    "MaxAgeSeconds": 3000
  }
]
```

Tanpa aturan ini, unggah KTP, bukti transfer, dan foto check-in gagal di browser walaupun API sehat.

### B3. Konfigurasi backend
Buat `backend/.env` khusus production di server (jangan di-commit). Berangkat dari `backend/.env.example`, ubah:

| Variabel | Nilai production |
|---|---|
| `NODE_ENV` | `production` |
| `TRUST_PROXY` | `1` bila ada satu reverse proxy di depan API |
| `CORS_ORIGINS` | `https://app.antasena.id` |
| `DATABASE_URL` | URL database terkelola |
| `PII_ENCRYPTION_KEY`, `PII_HASH_KEY` | Kunci **baru**. Simpan di password manager. Kunci hilang = NIK tidak bisa dibaca lagi. |
| `JWT_SECRET` | Rahasia **baru**, sama dengan frontend |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` | Dari penyedia storage. `S3_FORCE_PATH_STYLE=false` untuk AWS S3; `true` untuk sebagian layanan S3-compatible. |
| `COOKIE_DOMAIN` | `.antasena.id` |
| `APP_URL` | `https://app.antasena.id` (dipakai di tautan email & WhatsApp) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM` | Dari penyedia SMTP |
| `WA_PROVIDER`, `WA_API_URL`, `WA_API_TOKEN` | `http` + endpoint & token penyedia. **Jangan `log`**: penghuni tidak akan menerima OTP. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Buat sekali dengan `npx web-push generate-vapid-keys`. Jangan diganti setelah rilis. |
| `APPROVAL_ALLOW_SUPERADMIN`, `TICKET_AUTO_CLOSE_DAYS` | Sesuai keputusan Q-04 dan Q-15 |

### B4. Build & jalankan backend

```bash
docker build -t antasena-api:1.2.0 ./backend

# Migrasi database: setiap rilis, SEBELUM container baru dijalankan
docker run --rm --env-file backend/.env antasena-api:1.2.0 npx prisma migrate deploy

docker run -d --name antasena-api --restart unless-stopped \
  --env-file backend/.env -p 127.0.0.1:4000:4000 antasena-api:1.2.0
```

- Ganti `1.2.0` dengan tag rilis. Simpan tag sebelumnya untuk rollback.
- **Jalankan satu instance saja.** Job terjadwal (tagihan, denda, notifikasi, eskalasi SLA keluhan, tutup otomatis) berjalan di dalam proses; dua instance menjalankannya dua kali.
- Image sudah punya health check ke `GET /api/v1/health` (503 bila database putus).
- Zona waktu container `Asia/Jakarta`; jadwal job mengikuti WIB.

### B5. Build & jalankan frontend
`NEXT_PUBLIC_API_URL` dan `STORAGE_ORIGIN` ditanam saat build, jadi wajib diberikan di tahap build. `STORAGE_ORIGIN` adalah asal object storage (bagian awal presigned URL) yang diizinkan Content-Security-Policy; tanpanya foto dan unggahan diblokir browser. `JWT_SECRET` dibaca saat berjalan.

```bash
docker build --build-arg NEXT_PUBLIC_API_URL=https://api.antasena.id/api/v1 \
  --build-arg STORAGE_ORIGIN=https://files.antasena.id \
  -t antasena-web:1.2.0 .

docker run -d --name antasena-web --restart unless-stopped \
  -e JWT_SECRET='<sama dengan backend>' -p 127.0.0.1:3000:3000 antasena-web:1.2.0
```

Mengganti URL API berarti build ulang image frontend.

**Alternatif Vercel:** impor repository, isi `NEXT_PUBLIC_API_URL`, `STORAGE_ORIGIN`, dan `JWT_SECRET` di *Environment Variables*, lalu deploy. Backend tetap di server sendiri. Pastikan domain frontend tercantum di `CORS_ORIGINS` dan CORS bucket, dan berada di bawah `COOKIE_DOMAIN` (mis. `app.antasena.id`, bukan `*.vercel.app`).

### B6. Reverse proxy & HTTPS
Contoh Caddy (sertifikat HTTPS otomatis):

```
app.antasena.id {
    reverse_proxy 127.0.0.1:3000
}

api.antasena.id {
    reverse_proxy 127.0.0.1:4000
}
```

Bila memakai Nginx, isi `X-Forwarded-For` dan set `TRUST_PROXY=1`, agar batas OTP per IP menghitung IP penghuni, bukan IP proxy.

### B7. Akun Super Admin pertama
Seed menolak berjalan di production, dan akun pengelola lain dibuat oleh Super Admin dari **Pengguna & Akses**. Akun pertama dibuat sekali dengan skrip di dalam image backend (setelah migrasi, yang juga membuat peran bawaan):

```bash
docker run --rm -it --env-file backend/.env antasena-api:1.2.0 \
  node prisma/create-superadmin.js "Nama Admin" admin@antasena.id
```

Password (min. 12 karakter, huruf + angka) diketik saat diminta dan tidak tampil di layar maupun riwayat shell. Skrip menolak berjalan bila sudah ada Super Admin aktif; lupa password → **Lupa password?** di halaman masuk.

### B8. Data awal
- Properti, kamar, tenant, dan tunggakan dipindah dari data lama dengan `npm run data:import` (lihat [migrasi/README.md](migrasi/README.md)). Skrip ini memakai `ts-node`, jadi dijalankan dari checkout repository (`backend/`, setelah `npm ci`) dengan `DATABASE_URL` production, bukan dari dalam image.
- **Backup database dulu** sebelum `--commit`.

### B9. Smoke test setelah deploy

| Cek | Hasil yang diharapkan |
|---|---|
| `curl https://api.antasena.id/api/v1/health` | 200 |
| Buka `https://app.antasena.id/login`, masuk sebagai Super Admin | Dashboard tampil |
| Unggah foto KTP saat daftar tenant uji | Foto tampil (CORS bucket benar) |
| Undang pengguna uji | Email undangan diterima |
| Login penghuni uji dengan OTP | Kode masuk lewat WhatsApp |
| Lonceng → aktifkan push di HP | Notifikasi uji diterima |
| Chrome HP: menu → Instal aplikasi | Aplikasi terpasang |
| Log backend malam pertama | Job tagihan dan snapshot okupansi tercatat (lihat runbook bagian 4) |

Hapus data uji setelah selesai.

### B10. Merilis versi baru
1. Gabungkan `devel` ke `main` setelah CI hijau dan UAT lulus.
2. Backup database (atau pastikan backup otomatis malam sebelumnya sukses).
3. Build image backend dan frontend dengan tag baru.
4. `npx prisma migrate deploy` dengan image baru.
5. Ganti container backend, lalu frontend.
6. Smoke test singkat (health, login, satu halaman per peran).

Rollback: jalankan lagi image tag sebelumnya. Migrasi Prisma tidak punya *down*, jadi rilis hanya boleh menambah kolom/tabel; detail di [go-live-runbook.md](go-live-runbook.md) bagian 5. Backup & restore: [backup-restore.md](backup-restore.md).

---

## Bagian C: Masalah umum

| Gejala | Penyebab & solusi |
|---|---|
| Backend gagal start: error validasi env | Variabel wajib kosong atau formatnya salah (mis. kunci PII bukan 32 byte base64). Pesan error menyebut variabelnya. |
| `Can't reach database server at localhost:5433` | Docker belum berjalan atau `docker compose up -d` belum dijalankan. |
| Berhasil login tetapi langsung kembali ke halaman login | `JWT_SECRET` frontend dan backend berbeda, atau `COOKIE_DOMAIN` tidak cocok dengan domain frontend. |
| Request API diblokir CORS | Origin frontend belum ada di `CORS_ORIGINS`. |
| Unggah file gagal di browser, API tidak mencatat error | CORS bucket belum dipasang (B2) atau bucket belum dibuat. |
| Frontend production memanggil `localhost:4000` | `NEXT_PUBLIC_API_URL` tidak diberikan saat build. Build ulang dengan `--build-arg`. |
| Penghuni tidak menerima OTP | `WA_PROVIDER=log`, token penyedia salah, atau template OTP belum disetujui. Cek tabel `notifications` dan log backend. |
| Semua penghuni terkena batas OTP sekaligus | `TRUST_PROXY` belum di-set di belakang reverse proxy. |
| Tombol pasang aplikasi / push tidak muncul | Situs tidak dibuka lewat HTTPS, atau iPhone belum memasang ke layar utama (iOS 16.4+). |
| Perubahan halaman tidak terlihat setelah rilis | Service worker lama masih aktif. Naikkan `VERSION` di `public/sw.js` setiap rilis yang mengubah tampilan; pengguna cukup menutup semua tab aplikasi lalu membukanya lagi. |
| `migrate deploy` gagal | Jangan ubah folder migrasi yang sudah dirilis. Baca pesan error, pulihkan dari backup bila migrasi berhenti di tengah. |
