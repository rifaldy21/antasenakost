# Runbook go-live Fase 1

Panduan menyiapkan production, memindahkan data, memantau sistem, dan mundur bila gagal. Isi kolom **PJ** (penanggung jawab) sebelum hari-H.

## 1. Komponen production

| Komponen | Isi | Catatan |
|---|---|---|
| Frontend | Next.js (`npm run build` → `next start`) | `app.antasena.id` |
| Backend | Image dari `backend/Dockerfile`, port 4000 | `api.antasena.id`. Health check bawaan: `GET /api/v1/health` (503 bila database putus) |
| Database | PostgreSQL 16 terkelola | Backup otomatis harian + point-in-time recovery minimal 7 hari |
| Object storage | S3-compatible, bucket privat | Foto KTP/selfie, bukti transfer, kontrak, foto inspeksi |
| Email | SMTP transaksional | Undangan & reset password |

**Backend dijalankan 1 instance.** Job terjadwal (tagihan 00.05, harga 00.05, perpanjangan 00.10, snapshot okupansi 23.55, hold booking tiap 5 menit, pengiriman notifikasi tiap menit, semua WIB) berjalan di dalam proses. Dua instance akan menjalankannya dua kali. Bila nanti perlu lebih dari satu instance, pindahkan job ke worker terpisah dulu.

## 2. Konfigurasi (`backend/.env`)

Salin dari `backend/.env.example`, lalu ubah untuk production:

- `NODE_ENV=production`, `CORS_ORIGINS=https://app.antasena.id`, `COOKIE_DOMAIN=.antasena.id`, `APP_URL=https://app.antasena.id`.
- `PII_ENCRYPTION_KEY`, `PII_HASH_KEY`, dan `JWT_SECRET` **baru** (jangan pakai nilai lokal). `JWT_SECRET` harus sama dengan `.env.local` frontend.
- **Simpan `PII_ENCRYPTION_KEY` dan `PII_HASH_KEY` di password manager perusahaan.** Kunci yang hilang berarti NIK tidak bisa dibaca lagi, dan backup database pun tidak menolong.
- `APPROVAL_ALLOW_SUPERADMIN` sesuai keputusan Q-04.
- `TRUST_PROXY` = jumlah reverse proxy di depan API (biasanya `1`). Tanpa ini, batas OTP per IP menghitung semua penghuni sebagai satu IP proxy. Jangan diisi bila API terbuka langsung ke internet, karena header `X-Forwarded-For` bisa dipalsukan.
- `TICKET_AUTO_CLOSE_DAYS` sesuai keputusan Q-15 (default 3).
- WhatsApp & push (lihat [notifikasi.md](notifikasi.md)): `WA_PROVIDER=http` + `WA_API_URL`/`WA_API_TOKEN` setelah template disetujui, dan kunci VAPID baru. **Jangan pakai `WA_PROVIDER=log` di production**: penghuni tidak akan menerima kode OTP.

## 3. Urutan hari-H

| Waktu | Langkah | PJ |
|---|---|---|
| H-7 | Production siap, deploy versi rilis, `npx prisma migrate deploy`. Buat akun Super Admin. Smoke test dengan data uji, lalu kosongkan. | |
| H-5 | Pengelola mengirim CSV migrasi (lihat [migrasi/README.md](migrasi/README.md)). Jalankan dry-run di staging dan perbaiki sampai lolos. | |
| H-3 | Impor ke staging dengan `--commit`. Owner mencocokkan jumlah kamar, tenant, dan tunggakan. | |
| H-1 | Undang semua staff, atur properti & izin. Pelatihan (lihat [panduan-pengguna.md](panduan-pengguna.md)). | |
| H 08.00 | Bekukan pencatatan manual. Pengelola mengirim CSV final (pembayaran terakhir sudah masuk). | |
| H 09.00 | **Backup database**, lalu dry-run dan `--commit` di production. | |
| H 10.00 | Verifikasi: jumlah per status kamar, tenant aktif, total tunggakan di `/laporan?r=aging`, dan 3 kontrak acak. Owner menandatangani hasil cocok. | |
| H 11.00 | Staff mulai memakai sistem. Tim siaga sampai job malam selesai. | |
| H+1 08.00 | Periksa hasil job malam: invoice terbit sesuai jadwal, tidak ada invoice ganda, snapshot okupansi tercatat. | |

## 4. Monitoring & alert

| Sinyal | Cara | Alert bila |
|---|---|---|
| Uptime API | Uptime checker ke `/api/v1/health` tiap 1 menit | 3 kali gagal berturut-turut |
| Uptime frontend | Uptime checker ke halaman `/login` | 3 kali gagal berturut-turut |
| Error API | Log container, filter status 5xx | > 5 error dalam 5 menit |
| Job malam | Log container: `Job tagihan: … invoice terbit` (00.05) dan `Snapshot okupansi N properti.` (23.55) | Salah satu tidak muncul di malam itu, atau ada error |
| Notifikasi | Query pesan gagal permanen di [notifikasi.md](notifikasi.md) bagian 3 | Ada pesan WA gagal permanen dalam 1 jam terakhir |
| Database | Dashboard penyedia: CPU, koneksi, disk | Disk > 80%, koneksi > 80% |
| Backup | Laporan penyedia | Backup harian gagal |
| Eskalasi keluhan | Log container: `Eskalasi SLA` | Lebih dari 5 eskalasi per hari (staff kewalahan) |

Prosedur backup dan uji restore: [backup-restore.md](backup-restore.md). Hasil uji keamanan dan beban: [keamanan-kinerja.md](keamanan-kinerja.md). Rilis Fase 2 diuji dengan [uat-fase-2.md](uat-fase-2.md).

Alert dikirim ke grup WhatsApp/email tim teknis. Staff melapor kendala ke PJ dukungan, yang mencatatnya di tabel temuan [UAT](uat-fase-1.md).

## 5. Rollback

**Aplikasi bermasalah, data aman:**
1. Deploy ulang image/tag rilis sebelumnya.
2. Bila rilis membawa migrasi database, pastikan migrasinya hanya menambah (kolom/tabel baru). Migrasi Prisma tidak punya *down*; jangan menghapus kolom di rilis yang sama dengan kode yang berhenti memakainya.

**Data migrasi salah (sebelum staff mulai bekerja):**
1. Hentikan backend.
2. Pulihkan backup dari langkah H 09.00.
3. Perbaiki CSV, ulangi dry-run → `--commit` → verifikasi.

**Data migrasi salah (staff sudah bekerja):** jangan pulihkan backup, karena transaksi baru akan hilang. Perbaiki per data lewat aplikasi (ubah status, batalkan invoice, credit note). Semua perbaikan tercatat di Audit Log.

**Sistem tidak bisa dipakai lebih dari 4 jam di hari-H:** kembali ke pencatatan manual, catat semua transaksi selama gangguan, dan masukkan ke sistem setelah pulih.
