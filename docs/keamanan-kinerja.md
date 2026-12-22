# Hardening keamanan & kinerja (S8-07)

Hasil pemeriksaan keamanan (OWASP Top 10, IDOR) dan load test sebelum rilis Fase 2, beserta cara mengulanginya di staging. Prosedur backup & restore ada di [backup-restore.md](backup-restore.md).

Status per 14-12-2026: pemeriksaan kode, uji IDOR otomatis, dan load test dijalankan di lingkungan lokal (data seed). **Scan OWASP ZAP dan load test di staging belum dijalankan** karena staging belum tersedia (S6-08.3). Jalankan bagian 3 dan 4 begitu staging siap, lalu isi tabel hasil.

## 1. OWASP Top 10 (2021)

| # | Risiko | Kontrol yang ada | Temuan & tindak lanjut |
|---|---|---|---|
| A01 | Broken Access Control | Guard global: semua endpoint wajib login kecuali `@Public()`. Token penghuni ditolak di endpoint pengelola dan sebaliknya (`@ForAudience`). Data dibatasi cakupan properti (`scopeWhere`, `can(user, izin, propertyId)`); data di luar cakupan dijawab 404. Portal selalu memfilter `tenantId` dari token. | **Diperbaiki:** `GET /files/:id/url` sebelumnya memberi URL file privat (bukti transfer, kontrak bertanda tangan, lampiran approval/keluhan) kepada pengguna login mana pun yang tahu UUID-nya. Sekarang file privat hanya untuk pengunggah, peran global, atau staff di properti pemilik datanya; selain itu 404. |
| A02 | Cryptographic Failures | Password argon2. NIK dienkripsi AES-GCM + blind index HMAC. Cookie sesi `httpOnly`, `Secure` di produksi, `SameSite=Lax`. Kode OTP dan token reset hanya disimpan sebagai hash. File privat lewat signed URL 5 menit. | Pastikan TLS di depan API dan storage (runbook bagian 1). |
| A03 | Injection | Query lewat Prisma (parameterized). Raw SQL memakai tagged template `$queryRaw\`…${x}\`` (ter-parameter). Input divalidasi `class-validator` dengan `whitelist` + `forbidNonWhitelisted`. | Tidak ada temuan. |
| A04 | Insecure Design | Aturan bisnis di server (BR-01 overlap kontrak lewat exclusion constraint, BR-20 petugas tiket, BR-21 penutupan tiket). Idempotency key untuk kiriman offline. | Tidak ada temuan. |
| A05 | Security Misconfiguration | `helmet()`, CORS hanya `CORS_ORIGINS`, Swagger mati di produksi, pesan error 500 tanpa detail. Env divalidasi saat start (aplikasi menolak start bila salah). | **Diperbaiki:** tanpa `trust proxy`, di belakang Nginx/load balancer `req.ip` berisi IP proxy, sehingga batas login per IP berlaku untuk semua orang sekaligus dan kolom IP audit log salah. Tambah `TRUST_PROXY` (isi `1` di produksi); API memberi peringatan saat start bila produksi masih `0`. **Diperbaiki (22-12-2026):** frontend belum mengirim security header. `next.config.mjs` kini mengirim Content-Security-Policy (`frame-ancestors 'none'`, `object-src 'none'`, sumber skrip/gambar/koneksi dibatasi ke situs sendiri, API, storage `STORAGE_ORIGIN`, dan Google Fonts), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, dan HSTS di produksi. |
| A06 | Vulnerable Components | Dependensi terkunci di `package-lock.json`. | Jalankan `npm audit --omit=dev` di root dan `backend/` sebelum rilis; perbarui paket dengan temuan High/Critical. **Diperbaiki (22-12-2026):** Next.js 14.2.15 → 14.2.35, menutup *Authorization Bypass in Middleware* (GHSA-f82v-jwr5-mffw, header `x-middleware-subrequest`). **Sisa:** advisory Next yang baru diperbaiki di seri 15/16 (Server Actions, rewrites, i18n, image optimizer remote — fitur yang tidak dipakai) → rencanakan upgrade mayor. `exceljs`→`unzipper` (Zip Slip) tidak terpakai karena aplikasi hanya *menulis* xlsx; jangan pakai exceljs untuk membaca file kiriman pengguna. Temuan `prisma` ada di tooling CLI. |
| A07 | Identification & Auth Failures | Akses token 15 menit, refresh token dirotasi; reuse mencabut semua sesi. Kunci akun 5× gagal / 15 menit. OTP: 3 kirim/jam per nomor, 20/jam per IP, 5 kali salah, respons sama untuk nomor tak terdaftar. | **Diperbaiki (22-12-2026):** belum ada rate limit global. `@nestjs/throttler` aktif: semua endpoint 600 request/menit per IP (`THROTTLE_PER_MIN`), login/OTP/reset password 20/menit, katalog publik `/public/*` 120/menit. Layout frontend kini memverifikasi tanda tangan token sendiri (sebelumnya hanya membaca klaim, mengandalkan middleware). |
| A08 | Software & Data Integrity | Audit log append-only (trigger database, ikut terpulihkan dari backup). Upload: tipe & ukuran dicek di presign, di storage (policy), dan saat konfirmasi (`HeadObject`). | **Diperbaiki (22-12-2026):** isi file tidak diperiksa, sehingga exe/html yang diganti nama menjadi `.jpg`/`.pdf` diterima. Konfirmasi kini membaca 1 KB pertama dan mencocokkan *magic bytes* (JPEG, PNG, WEBP, HEIC, PDF, MP4/MOV); file yang tidak cocok ditolak `FILE_REJECTED` dan dihapus dari storage (uji e2e di `qris.e2e-spec.ts`). |
| A09 | Logging & Monitoring Failures | Audit log untuk semua perubahan penting, termasuk akses foto KTP. Log notifikasi gagal tersimpan. | Alert produksi diatur saat S6-08.3 (runbook bagian 4). |
| A10 | SSRF | URL tujuan dari konfigurasi (`WA_API_URL`, S3), kecuali endpoint Web Push yang dikirim browser saat berlangganan (wajib `https`, divalidasi `IsUrl`). | **Risiko rendah, belum diubah:** pengguna login bisa mendaftarkan endpoint push `https` sembarang, lalu server mengirim POST terenkripsi ke sana. Bila ingin ditutup, batasi host ke layanan push resmi (`fcm.googleapis.com`, `*.push.apple.com`, `updates.push.services.mozilla.com`, `*.notify.windows.com`) di `PushSubscribeDto`. |

### Uji IDOR otomatis

`backend/test/tickets.e2e-spec.ts` (blok S8-07) dan suite e2e lain menguji:

- Staff Ciledug membuka/mengubah tiket, lampiran, riwayat tenant, dan file privat milik Bogor → 404.
- Penghuni membuka tiket atau lampiran penghuni lain → 404; token penghuni di endpoint pengelola (`/tickets`, `/tenants/:id/history`) → 403.
- Owner (mode lihat) mengubah tiket atau status kamar dari tiket → 403.
- File yang belum dilampirkan ke data mana pun hanya bisa dibuka pengunggahnya.

```bash
cd backend && npm run test:e2e
```

## 2. Kinerja (NFR-08: p95 < 500 ms)

Indeks ditinjau untuk query yang paling sering dipanggil. Tambahan Sprint 8: `tickets(status, sla_due_at)` untuk job eskalasi, `tickets(status, resolved_at)` untuk tutup otomatis, dan `tickets(tenant_id, created_at)` untuk portal. Query lain sudah tercakup indeks yang ada (mis. `invoices(status, due_date)`, `rooms(property_id, status)`, `notifications(user_id, read_at)`).

### Hasil load test lokal (14-12-2026)

50 pengguna bersamaan, 30 detik, jeda 0,5–1,5 detik per request, campuran 12 endpoint (dashboard, badge, kamar, tenant, tagihan, keluhan, laporan, pencarian). API build produksi (`node dist/main`) dan PostgreSQL 16 di Docker pada laptop pengembang; data seed (48 tenant, 260 invoice).

| Metrik | Hasil |
|---|---|
| Request sukses | 1.476 (49 req/detik), 0 error |
| p50 / p95 / p99 | 23 ms / **53 ms** / 389 ms |
| Endpoint p95 tertinggi | `GET /dashboard` 415 ms, `GET /inspections/today` 342 ms, `GET /tickets` 329 ms |

p99 ±400 ms berasal dari request pertama tiap endpoint (koneksi pool & JIT masih dingin). Data seed jauh lebih kecil dari data produksi, jadi **ulangi di staging setelah migrasi data**.

### Menjalankan ulang

```bash
# Tanpa dependensi tambahan (Node 20+). Keluar dengan kode 1 bila p95 ≥ 500 ms atau ada error.
cd backend && VUS=50 DURATION=60 API=https://api.staging.antasena.id/api/v1 PASSWORD=… npm run load:test

# Dengan k6 (ramp 0 → 50 VU, 2 menit stabil; threshold p95 < 500 ms dan error < 1%).
k6 run -e API=https://api.staging.antasena.id/api/v1 -e PASSWORD=… backend/scripts/load/k6-api.js
```

Jangan jalankan terhadap produksi: skrip memakai akun demo dan menambah beban nyata.

## 3. Scan OWASP ZAP (staging)

Jalankan baseline scan (pasif, aman untuk staging) terhadap frontend dan API:

```bash
docker run --rm -v "$PWD:/zap/wrk" ghcr.io/zaproxy/zaproxy:stable \
  zap-baseline.py -t https://app.staging.antasena.id -r zap-frontend.html
docker run --rm -v "$PWD:/zap/wrk" ghcr.io/zaproxy/zaproxy:stable \
  zap-api-scan.py -t https://api.staging.antasena.id/docs/openapi.json -f openapi -r zap-api.html
```

`/docs/openapi.json` hanya tersedia bila staging berjalan dengan `NODE_ENV` selain `production`; bila tidak, pakai `backend/openapi.json` dari repo (`-t /zap/wrk/backend/openapi.json`). Untuk endpoint yang perlu login, tambahkan cookie sesi akun uji lewat opsi `-z "-config replacer.full_list(0).matchstr=Cookie …"`.

| Tanggal | Target | High | Medium | Tindak lanjut |
|---|---|--:|--:|---|
| _belum dijalankan_ | | | | |

## 4. Checklist sebelum rilis Fase 2

- [x] Uji IDOR otomatis lulus (`npm run test:e2e`).
- [x] Load test lokal lulus (p95 < 500 ms).
- [x] Latihan restore backup lokal berhasil ([backup-restore.md](backup-restore.md)).
- [ ] `TRUST_PROXY` diisi sesuai jumlah proxy di produksi.
- [ ] `STORAGE_ORIGIN` diisi saat build frontend (asal object storage, untuk CSP).
- [ ] `npm audit --omit=dev` tanpa temuan High/Critical (root dan `backend/`).
- [ ] Scan ZAP staging: tidak ada temuan High.
- [ ] Load test staging dengan data hasil migrasi: p95 < 500 ms.
- [ ] Latihan restore dari backup penyedia (bukan dump manual) di staging.
