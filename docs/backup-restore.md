# Backup & restore database (S8-07.3, NFR-07)

Target NFR-07: backup harian, retensi minimal 30 hari. Dokumen ini untuk tim DevOps/PJ teknis.

## 1. Yang dibackup

| Data | Lokasi | Cara backup |
|---|---|---|
| Database (semua data bisnis, audit log) | PostgreSQL 16 | Backup otomatis harian penyedia + point-in-time recovery (runbook go-live bagian 1). Dump mingguan tambahan (bagian 2) disimpan terpisah. |
| File (KTP, bukti transfer, kontrak, foto) | Bucket S3 | Versioning bucket aktif + lifecycle hapus versi lama setelah 30 hari. |
| Kunci `PII_ENCRYPTION_KEY`, `PII_HASH_KEY`, `JWT_SECRET`, kunci VAPID | Password manager perusahaan | Disimpan saat produksi disiapkan. **Tanpa `PII_ENCRYPTION_KEY`, NIK di backup tidak bisa dibaca.** |

Backup database tanpa backup bucket (atau sebaliknya) tetap berguna, tetapi tautan file di data yang dipulihkan bisa mengarah ke objek yang sudah tidak ada.

## 2. Dump manual

Dipakai sebelum perubahan besar (migrasi data, rilis dengan migrasi skema) dan sebagai salinan mingguan di luar penyedia.

```bash
# Format custom (-Fc): terkompresi, bisa dipulihkan sebagian.
pg_dump "$DATABASE_URL" -Fc -f antasena-$(date +%Y%m%d-%H%M).dump
```

Simpan file dump di storage terenkripsi yang berbeda dari database produksi, retensi 30 hari. Dump berisi data pribadi (nama, no. HP, NIK terenkripsi): perlakukan sama seperti database.

## 3. Restore

**Jangan pernah restore langsung ke database produksi yang sedang dipakai.** Pulihkan ke database baru, periksa, lalu alihkan aplikasi.

```bash
# 1. Database kosong baru
psql "$ADMIN_URL" -c "CREATE DATABASE antasena_restore"

# 2. Pulihkan (berhenti di error pertama)
pg_restore -d "postgresql://…/antasena_restore" --no-owner --exit-on-error antasena-YYYYMMDD-HHMM.dump

# 3. Periksa (bagian 4), lalu arahkan DATABASE_URL backend ke database baru dan restart backend.
#    Jangan jalankan `prisma migrate reset`. Bila versi aplikasi lebih baru dari dump, jalankan
#    `npm run db:deploy` untuk menerapkan migrasi yang belum ada.
```

Restore dari backup penyedia (PITR): ikuti konsol penyedia untuk membuat instance baru pada waktu tertentu, lalu lakukan pemeriksaan yang sama sebelum mengalihkan aplikasi.

## 4. Pemeriksaan setelah restore

```sql
-- Jumlah baris tabel utama (bandingkan dengan sumber / laporan terakhir)
SELECT 'tenants', count(*) FROM tenants UNION ALL SELECT 'contracts', count(*) FROM contracts
UNION ALL SELECT 'invoices', count(*) FROM invoices UNION ALL SELECT 'payments', count(*) FROM payments
UNION ALL SELECT 'tickets', count(*) FROM tickets UNION ALL SELECT 'audit_logs', count(*) FROM audit_logs
UNION ALL SELECT 'migrations', count(*) FROM _prisma_migrations;

-- Pengaman database ikut terpulihkan: audit log append-only (BR-22) dan anti-tumpang-tindih kontrak (BR-01)
SELECT tgname FROM pg_trigger WHERE tgrelid = 'audit_logs'::regclass AND NOT tgisinternal;  -- 2 trigger
SELECT conname FROM pg_constraint WHERE conname = 'contracts_no_overlap';                   -- 1 baris
```

Lalu di aplikasi: login staff, buka satu tenant (NIK tersamar tampil = kunci PII cocok), buka satu kuitansi PDF, dan buka Dashboard.

## 5. Latihan restore

Lakukan tiap 3 bulan dan setiap kali penyedia/infrastruktur database berubah. Catat hasilnya di tabel.

| Tanggal | Lingkungan | Sumber | Ukuran | Waktu dump / restore | Hasil | Oleh |
|---|---|---|---|---|---|---|
| 14-12-2026 | Lokal (Docker, PostgreSQL 16) | `pg_dump -Fc` dari database seed | 169 KB | 1 dtk / 2 dtk | **Berhasil.** Jumlah baris 7 tabel sama persis (tenants 48, contracts 46, invoices 260, payments 256, tickets 4, audit_logs 7, migrations 10). Trigger `audit_logs_no_update_delete` dan `audit_logs_no_truncate` serta constraint `contracts_no_overlap` terpulihkan; `UPDATE audit_logs` di database pulihan ditolak trigger. | Tim dev |
| _berikutnya_ | Staging | Backup penyedia (PITR) | | | | |

Latihan di staging dengan backup penyedia masih perlu dilakukan setelah staging/produksi siap (S6-08.3).
