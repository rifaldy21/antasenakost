# Antasena Tropical — Sistem Smart Kost (Mockup Modul Utama)

Mockup siap deploy untuk 9 Modul Utama, dibangun dengan stack yang direkomendasikan di proposal teknis:
**Next.js 14 (App Router) + React 18 + TypeScript**, berbentuk **PWA** (bisa dipasang di HP, tablet, dan laptop).

Data masih berupa data contoh di `lib/data.ts`. Tahap berikutnya, data ini diganti dengan panggilan ke REST API (NestJS + PostgreSQL).

## Halaman

| URL | Modul | Yang bisa dicoba |
| --- | --- | --- |
| `/login` | M1 Login | Login (mockup: langsung masuk) |
| `/dashboard` | M8 Dashboard | Okupansi, target pendapatan, tunggakan, agenda |
| `/properti` | M2 Property | Data properti dan pengaturan default |
| `/kamar` | M3 Room | Denah per lantai, pilih kamar, ubah status dengan alasan wajib |
| `/tenant` | M4 Tenant | Cari & filter, detail, pendaftaran dengan kamera HP, peringatan NIK blacklist (coba NIK berakhiran 4471) |
| `/booking` | M5 Booking | Formulir 4 langkah, ringkasan kontrak terhitung otomatis, approval diskon |
| `/checkin` | M6 Check-in/out | Checklist + foto (min. 3), kalkulator refund deposit |
| `/tagihan` | M7 Payment | Filter status, verifikasi/tolak bukti transfer, catat tunai, batalkan, credit note |
| `/laporan` | M9 Reporting | Laporan pendapatan/okupansi/tunggakan, **ekspor CSV (Excel)**, cetak PDF |
| `/pengaturan` | M1 User & Akses | Daftar pengguna, matriks hak akses per peran |
| `/offline` | PWA | Halaman saat tidak ada koneksi |


## Peran & akun demo

Buka `/login`, pilih peran, lalu masuk (password apa saja). Peran disimpan di cookie `role`; `middleware.ts` mengalihkan halaman yang tidak diizinkan ke beranda peran.

| Peran | Pengguna demo | Beranda | Menu yang terlihat | Hak aksi utama |
|---|---|---|---|---|
| Super Admin | Admin Antasena | `/dashboard` | Semua menu + Persetujuan, Audit Log, Pengguna & Akses | Kelola properti, kamar, tenant, pembayaran, hak akses |
| Owner | Rina Susanti | `/dashboard` | Dashboard, Persetujuan, Laporan, data properti (lihat), Audit Log | Setujui/tolak diskon, hapus denda, refund, blacklist, perubahan harga; laporan pendapatan |
| Staff | Budi (Bogor) | `/dashboard` (tugas hari ini) | Kamar, Tenant, Booking, Check-in/out, Tagihan, Laporan operasional | Ubah status kamar, daftar tenant, booking, check-in/out, verifikasi bayar; *ajukan* blacklist & pembatalan |
| Tenant | John (Kamar 101) | `/portal` | Beranda, Tagihan saya, Kontrak | Lihat tagihan, unggah bukti transfer, unduh kuitansi & kontrak |

Konfigurasi peran ada di `lib/roles.ts` (menu, navigasi mobile, cakupan properti, daftar izin). Untuk produksi, ganti cookie demo dengan JWT dari backend dan validasi izin juga di API.

## Menjalankan di komputer

Butuh **Node.js 20+** dan **Docker Desktop**.

### 1. Layanan pendukung (PostgreSQL, object storage S3, Mailpit)
```bash
docker compose up -d
```
| Layanan | Alamat |
|---|---|
| PostgreSQL | `localhost:5433` (user/pass/db: `antasena`) |
| Object storage S3 (SeaweedFS) | `http://localhost:8333` |
| Mailpit (email uji) | `http://localhost:8025` |

### 2. Backend API (`backend/`, NestJS + Prisma)
```bash
cd backend
cp .env.example .env      # lalu isi PII_ENCRYPTION_KEY & PII_HASH_KEY (perintah pembuatnya ada di file)
npm install
npm run db:migrate        # buat tabel
npm run db:seed           # isi data contoh (setara lib/data.ts)
npm run start:dev         # http://localhost:4000/api/v1 · Swagger http://localhost:4000/docs
```
Perintah lain: `npm test`, `npm run test:e2e`, `npm run lint`, `npm run db:studio`, `npm run db:reset`, `npm run openapi:export`.

### 3. Frontend (root, Next.js)
```bash
cp .env.example .env.local
npm install
npm run dev               # http://localhost:3000
```
Perintah lain: `npm run typecheck`, `npm run lint`, `npm run api:types` (generate tipe dari `backend/openapi.json`).

Halaman masih memakai data contoh `lib/data.ts` dan dipindah ke API bertahap mulai Sprint 1 lewat `lib/api/client.ts`.
Service worker (offline & pasang aplikasi) hanya aktif di build produksi (`npm run build && npm start`).

### Konvensi
- Konvensi API: [docs/api-conventions.md](docs/api-conventions.md)
- Format commit dicek otomatis: `feat(S3-04): ringkasan` (lihat `commitlint.config.cjs`)
- Backlog & cara kerja sprint: [docs/Sprint-Backlog-Antasena-Smart-Kost.md](docs/Sprint-Backlog-Antasena-Smart-Kost.md)

## Deploy

Langkah lengkap (lokal, konfigurasi production, migrasi, akun Super Admin pertama, smoke test): [docs/menjalankan-dan-deploy.md](docs/menjalankan-dan-deploy.md).

### Opsi A — Vercel (paling cepat)
1. Unggah folder ini ke repository GitHub/GitLab.
2. Di vercel.com pilih **Add New → Project**, impor repository, klik **Deploy** (pengaturan default Next.js sudah cukup).
3. Aplikasi langsung tersedia di HTTPS, sehingga bisa dipasang sebagai PWA.

### Opsi B — Docker (server sendiri / cloud region Jakarta)
```bash
docker build --build-arg NEXT_PUBLIC_API_URL=https://api.antasena.id/api/v1 -t antasena-web .
docker run -d -p 3000:3000 -e JWT_SECRET=... --name antasena-web antasena-web
```
Backend punya image sendiri: `docker build -t antasena-api ./backend` (cara menjalankan migrasi ada di komentar `backend/Dockerfile`).

Pasang reverse proxy (Nginx/Caddy) dengan sertifikat SSL di depannya, misalnya `app.antasena.id`. **PWA wajib HTTPS** agar bisa dipasang.

## Memasang sebagai aplikasi
- **Android (Chrome):** buka situs → banner “Pasang aplikasi” atau menu ⋮ → *Install app*.
- **iPhone (Safari):** tombol Bagikan → *Add to Home Screen*.
- **Laptop (Chrome/Edge):** ikon pasang di kolom alamat.

## Struktur
```
app/                 halaman frontend (App Router)
  (app)/             halaman pengelola, memakai sidebar + navigasi bawah HP
  (tenant)/portal/   portal penghuni
  login/  offline/
components/          UI bersama, QueryProvider, state data, FileUpload
lib/api/             klien REST API, unggah file, tipe hasil generate OpenAPI
lib/data.ts          data contoh mockup (diganti API bertahap)
lib/format.ts        format Rupiah
backend/             REST API NestJS + Prisma (PostgreSQL)
  prisma/            skema, migrasi, seed
  src/               modul API (health, files, common, config, auth/permissions)
docs/                analisis bisnis, sprint backlog, konvensi API
docker-compose.yml   layanan pendukung development
.github/workflows/   CI (lint, typecheck, test, build)
public/              manifest PWA, service worker, ikon, logo
Dockerfile           build frontend multi-stage, output standalone
```

## Langkah menuju sistem produksi
1. Bangun backend NestJS + PostgreSQL sesuai proposal, lalu ganti impor `lib/data.ts` dengan `fetch` ke API.
2. Tambah autentikasi JWT dan pembatasan akses per peran & properti.
3. Pindahkan logika denda, refund, dan cek bentrok booking ke server (di mockup dihitung di browser).
4. Aktifkan Web Push (kunci VAPID) untuk notifikasi staff dan owner.
