# Sprint Backlog — Antasena Smart Kost

| Item | Keterangan |
|---|---|
| Versi | 1.2 (status task per 11 Desember 2026) |
| Tanggal | 11 Desember 2026 |
| Dasar | [Analisis-Bisnis-Antasena-Smart-Kost.md](Analisis-Bisnis-Antasena-Smart-Kost.md) — kode FR, BR, T, dan Q di bawah merujuk ke dokumen tersebut |
| Versi impor | [Sprint-Backlog-Antasena-Smart-Kost.csv](Sprint-Backlog-Antasena-Smart-Kost.csv) (Jira / GitHub Projects / Trello) |

---

## 1. Cara Kerja

### 1.1 Asumsi tim dan sprint
- **Panjang sprint:** 2 minggu (10 hari kerja).
- **Tim:** 1 PO/BA, 2 Backend (NestJS), 2 Frontend (Next.js), 1 QA, dan DevOps paruh waktu.
- **Kapasitas:** ±30–38 story point (SP) per sprint. Angka ini dikalibrasi ulang setelah Sprint 1.
- **Story point:** skala Fibonacci (1, 2, 3, 5, 8, 13). Story bernilai 13 wajib dipecah sebelum masuk sprint.
- **Prioritas:** Must / Should / Could, sesuai dokumen analisis.

### 1.2 Konvensi ID
| Pola | Contoh | Arti |
|---|---|---|
| `S<sprint>-<nn>` | `S3-04` | Story di sprint 3 |
| `S<sprint>-<nn>.<n>` | `S3-04.2` | Task dari story tersebut |
| `B-<nn>` | `B-03` | Item backlog yang belum dijadwalkan |
| Label bidang | `[BE] [FE] [QA] [DevOps] [BA]` | Siapa yang mengerjakan |

- **Branch:** `feat/S3-04-cek-bentrok`, `fix/S4-05-denda`
- **Commit/PR:** format Conventional Commits dengan ID story sebagai scope, misalnya `feat(S3-04): validasi bentrok periode kontrak`. Format ini dicek otomatis oleh hook `commit-msg` (commitlint).

### 1.3 Kolom papan kerja
`Backlog → Ready → In Progress → Code Review → QA → Done`

### 1.4 Definition of Ready (story boleh masuk sprint bila)
- Kriteria penerimaan jelas dan sudah disepakati PO.
- Keputusan bisnis yang menjadi syaratnya (lihat bagian 3) sudah dijawab.
- Dependensi sudah Done atau dijadwalkan di sprint yang sama dan dikerjakan lebih dulu.
- Desain UI tersedia. Untuk sebagian besar story, mockup yang ada sudah menjadi acuan.

### 1.5 Definition of Done
- Kode sudah di-review minimal 1 orang dan di-merge ke `main` lewat PR.
- Unit test lulus. Logika finansial (denda, refund, total invoice, nilai kontrak) memiliki cakupan test ≥ 90%.
- Otorisasi sudah diuji: peran tanpa izin dan staff dari properti lain ditolak API (403).
- Aksi penting tercatat di audit log (FR-M11-02).
- Lolos QA di staging dan dokumentasi API (OpenAPI) diperbarui.
- Data contoh dari `lib/data.ts` di halaman terkait sudah diganti dengan panggilan API.

### 1.6 Ritme sprint
| Kegiatan | Waktu | Durasi |
|---|---|---|
| Sprint planning | Senin, hari 1 | 2 jam |
| Daily standup | Setiap hari | 15 menit |
| Backlog refinement | Rabu, minggu ke-2 | 1 jam |
| Sprint review (demo ke Owner) | Jumat, hari 10 | 1 jam |
| Retrospektif | Jumat, hari 10 | 45 menit |

### 1.7 Status task di dokumen ini
- `[x]` berarti task sudah dikerjakan dan di-merge ke branch `devel`. Catatan miring di belakangnya menjelaskan bila implementasi berbeda dari rencana.
- `[ ]` berarti task belum dikerjakan. Untuk task [QA], tanda `[x]` dengan catatan "otomatis" berarti skenarionya sudah tercakup test e2e/unit, tetapi uji manual QA di staging masih perlu dilakukan.
- Dokumen ini dan kolom `Status` di file CSV diperbarui setiap kali sebuah task selesai.

---

## 2. Ringkasan Sprint

| Sprint | Fase | Tema | Perkiraan tanggal* | SP | Hasil yang bisa didemokan | Progres task |
|---|---|---|---|--:|---|--:|
| 0 | 0 | Persiapan & fondasi teknis | 4–15 Jan 2027 | 25 | Repo backend, DB, CI/CD, staging, keputusan bisnis final | 16/24 |
| 1 | 1 | Auth, pengguna, otorisasi, audit, kerangka approval | 18–29 Jan 2027 | 36 | Login nyata, kelola staff & penugasan, audit log | 27/28 |
| 2 | 1 | Properti & kamar | 1–12 Feb 2027 | 37 | Tambah properti + kamar otomatis, denah, ubah status | 24/25 |
| 3 | 1 | Tenant, booking & kontrak | 15–26 Feb 2027 | 36 | Daftar tenant, booking tanpa bentrok, hold, PDF kontrak | 24/25 |
| 4 | 1 | Tagihan & pembayaran | 1–19 Mar 2027 (3 minggu, ada libur Idulfitri) | 36 | Invoice otomatis, meter, verifikasi bayar, denda | 22/22 |
| 5 | 1 | Check-in / check-out & perpanjangan | 22 Mar–2 Apr 2027 | 31 | Check-in berfoto, check-out + refund deposit | 15/15 |
| 6 | 1 | Approval, dashboard, laporan, go-live | 5–16 Apr 2027 | 37 | **Go-live Fase 1** untuk pengelola | 19/24 |
| 7 | 2 | Portal penghuni & notifikasi | 19–30 Apr 2027 | 31 | Login OTP WA, bayar dari portal, Web Push | 16/19 |
| 8 | 2 | Keluhan, offline, hardening | 3–14 Mei 2027 | 37 | Tiket kerusakan end-to-end, **rilis Fase 2** | 0/21 |
| — | 3 | Backlog lanjutan (belum dijadwalkan) | — | 59 | — | |
| | | **Total Fase 0–2** | | **306** | | |

\* Tanggal masih perkiraan. Sesuaikan dengan libur nasional dan cuti bersama 2027 (Idulfitri diperkirakan sekitar 10 Maret 2027).

### 2.1 Peta dependensi antar-sprint

```mermaid
flowchart LR
    S0[S0 Fondasi] --> S1[S1 Auth & Audit<br/>kerangka approval]
    S1 --> S2[S2 Properti & Kamar]
    S2 --> S3[S3 Tenant & Kontrak]
    S3 --> S4[S4 Tagihan]
    S4 --> S5[S5 Check-in/out]
    S5 --> S6[S6 Dashboard, Laporan<br/>Go-live F1]
    S6 --> S7[S7 Portal & Notifikasi]
    S7 --> S8[S8 Keluhan & Offline<br/>Rilis F2]
```

Tagihan (S4) dikerjakan **sebelum** check-in/out (S5) karena syarat check-in adalah deposit lunas, dan check-out memerlukan data tunggakan serta penerbitan invoice kekurangan.

---

## 3. Keputusan Bisnis yang Menjadi Syarat (Blocker)

Pertanyaan berikut harus dijawab Owner **paling lambat di sprint yang tertulis** agar story terkait memenuhi Definition of Ready.

| Q | Pertanyaan singkat | Menjadi syarat untuk | Batas jawaban |
|---|---|---|---|
| Q-13 | Satu tenant boleh menyewa lebih dari satu kamar? | S0-03 (skema DB) | Sprint 0 |
| Q-04 | Super Admin boleh menyetujui permintaan? | S1-07 | Sprint 0 |
| Q-02 | Deposit standar | S2-03, S3-05 | Sprint 1 |
| Q-12 | Retensi data KTP | S3-01 | Sprint 2 |
| Q-08 | Booking fee bisa dikembalikan? | S3-06 | Sprint 2 |
| Q-11 | Tanda tangan basah atau e-sign? | S3-07 | Sprint 2 |
| Q-01 | Rumus denda (masa tenggang, batas maksimal) | S4-05 | Sprint 3 |
| Q-05 | Tarif listrik & air | S4-02 | Sprint 3 |
| Q-14 | Pajak di invoice | S4-01 | Sprint 3 |
| Q-16 | Tagihan lain-lain (laundry, parkir, tamu) | S4-01 | Sprint 3 |
| Q-03 | Ambang approval refund | S5-05 | Sprint 4 |
| Q-07 | Kebijakan perpanjangan kontrak | S5-06 | Sprint 4 |
| Q-10 | Penyedia WhatsApp | S7-01, S7-02 | Sprint 5 |
| Q-15 | Tiket tertutup otomatis setelah N hari | S8-03 | Sprint 7 |
| Q-06, Q-09 | Sewa harian; payment gateway | Backlog Fase 3 | Sprint 6 |

---

## 4. Backlog per Sprint

### Sprint 0 — Persiapan & Fondasi Teknis
**Sasaran sprint:** fondasi teknis siap dan keputusan bisnis terkunci, sehingga Sprint 1 bisa langsung membangun fitur.

#### S0-01 · Finalisasi keputusan bisnis & sign-off dokumen
**SP:** 3 · **Prioritas:** Must · **Bergantung:** — · **Ref:** Q-01–Q-16
- Kriteria penerimaan:
  - Semua pertanyaan dengan batas "Sprint 0" sudah dijawab, dan sisanya punya tanggal jawaban.
  - Dokumen analisis diperbarui ke v1.1 dan disetujui Owner.
- Task:
  - [ ] S0-01.1 [BA] Workshop keputusan bisnis dengan Owner (Q-01–Q-16)
  - [ ] S0-01.2 [BA] Perbarui dokumen analisis (aturan bisnis, parameter, temuan)
  - [ ] S0-01.3 [BA] Sign-off Owner dan bekukan scope Fase 1

#### S0-02 · Inisialisasi proyek backend NestJS
**SP:** 3 · **Prioritas:** Must · **Bergantung:** — · **Ref:** NFR-02
- Kriteria penerimaan:
  - `npm run start:dev` berjalan dan endpoint `/health` merespons.
  - Swagger tersedia di `/docs`.
- Task:
  - [x] S0-02.1 [BE] Buat proyek NestJS dengan struktur modul per domain
  - [x] S0-02.2 [BE] Pasang ESLint, Prettier, Husky, dan commitlint
  - [x] S0-02.3 [BE] Konfigurasi environment (`.env.example`) dan validasi config
  - [x] S0-02.4 [BE] Pasang Swagger/OpenAPI dan endpoint health check

#### S0-03 · Skema database awal, migrasi & seed
**SP:** 5 · **Prioritas:** Must · **Bergantung:** S0-02 · **Ref:** Analisis bagian 9, T-06
- Kriteria penerimaan:
  - Migrasi membuat semua entitas inti (Property s.d. AuditLog). Tenant dan Contract sudah terpisah.
  - Seed memuat data contoh setara `lib/data.ts`: 2 properti, 48 kamar, tenant, dan invoice.
  - Nominal uang disimpan sebagai integer Rupiah, dan waktu disimpan dalam `timestamptz`.
- Task:
  - [x] S0-03.1 [BE] Finalisasi ERD dan pilih ORM (rekomendasi: Prisma) _(Prisma)_
  - [x] S0-03.2 [BE] Tulis migrasi untuk entitas inti beserta indeks dan constraint unik
  - [x] S0-03.3 [BE] Tulis script seed dari data contoh mockup
  - [ ] S0-03.4 [QA] Review skema terhadap aturan bisnis BR-01, BR-17, BR-23, dan BR-24

#### S0-04 · Infrastruktur, CI/CD & lingkungan staging
**SP:** 5 · **Prioritas:** Must · **Bergantung:** S0-02 · **Ref:** NFR-02, NFR-07
- Kriteria penerimaan:
  - Setiap PR menjalankan lint, test, dan build secara otomatis.
  - Merge ke `main` otomatis di-deploy ke staging (HTTPS) di region Jakarta.
  - Backup database harian aktif.
- Task:
  - [x] S0-04.1 [DevOps] Docker Compose untuk development (PostgreSQL, MinIO, Mailpit) _(object storage memakai SeaweedFS (S3-compatible), pengganti MinIO)_
  - [x] S0-04.2 [DevOps] Pipeline GitHub Actions untuk frontend dan backend
  - [ ] S0-04.3 [DevOps] Siapkan staging (app, DB terkelola, object storage, domain + SSL)
  - [ ] S0-04.4 [DevOps] Manajemen secret dan backup DB harian dengan retensi 30 hari

#### S0-05 · Konvensi & kontrak API
**SP:** 3 · **Prioritas:** Must · **Bergantung:** S0-02 · **Ref:** Analisis bagian 13
- Kriteria penerimaan:
  - Dokumen konvensi disepakati BE dan FE: format error, paginasi, filter, uang, tanggal (WIB), dan versi `/api/v1`.
- Task:
  - [x] S0-05.1 [BE] Standar format respons dan error, beserta global exception filter
  - [x] S0-05.2 [BE] Helper paginasi dan filter `?property=`
  - [ ] S0-05.3 [BE] Draft OpenAPI untuk endpoint Sprint 1–2

#### S0-06 · Lapisan API client di frontend
**SP:** 3 · **Prioritas:** Must · **Bergantung:** S0-05 · **Ref:** README "Langkah menuju produksi"
- Kriteria penerimaan:
  - Ada wrapper fetch yang mengirim token, menangani 401/403, dan menampilkan error yang seragam.
  - Tipe DTO di-generate dari OpenAPI.
  - Tersedia komponen loading, kosong, dan error.
- Task:
  - [x] S0-06.1 [FE] Buat API client dan konfigurasi `NEXT_PUBLIC_API_URL`
  - [x] S0-06.2 [FE] Generate tipe dari OpenAPI (`openapi-typescript`)
  - [x] S0-06.3 [FE] Pasang React Query/SWR dan komponen state (loading, kosong, error) _(React Query)_

#### S0-07 · Layanan unggah file (object storage)
**SP:** 3 · **Prioritas:** Must · **Bergantung:** S0-04 · **Ref:** NFR-13
- Kriteria penerimaan:
  - Unggah memakai signed URL, dengan validasi tipe (gambar/PDF) dan ukuran (maks. 10 MB).
  - Foto dikompres di klien sebelum diunggah.
  - File privat (KTP) hanya bisa diakses lewat URL bertanda tangan yang berumur pendek.
- Task:
  - [x] S0-07.1 [BE] Endpoint `POST /files/presign` dan pencatatan metadata file
  - [x] S0-07.2 [FE] Komponen unggah (kamera HP, kompresi, progres)
  - [ ] S0-07.3 [QA] Uji unggah dari Android dan iOS

---

### Sprint 1 — Auth, Pengguna, Otorisasi, Audit, Kerangka Approval
**Sasaran sprint:** pengguna nyata bisa login dan hanya melihat data sesuai peran dan properti. Setiap aksi penting tercatat.

#### S1-01 · Login pengelola (email + password, JWT)
**SP:** 5 · **Prioritas:** Must · **Bergantung:** S0-03, S0-06 · **Ref:** FR-M1-01, FR-M1-03, FR-M1-04, T-22
- Kriteria penerimaan:
  - Login berhasil menerbitkan access token dan refresh token (cookie httpOnly), lalu mengarahkan ke beranda peran.
  - Lima kali gagal dalam 15 menit mengunci sementara login dari IP/akun tersebut.
  - Logout mencabut refresh token. Cookie `role`/`uid` versi demo dihapus.
- Task:
  - [x] S1-01.1 [BE] Hash password (argon2), `POST /auth/login`, `/auth/refresh`, `/auth/logout`, `GET /me`
  - [x] S1-01.2 [BE] Rate limiting untuk endpoint auth _(pembatas login per akun & per IP (bukan throttler global, karena IP kantor dipakai bersama))_
  - [x] S1-01.3 [FE] Hubungkan halaman `/login` ke API. Pemilih akun demo hanya muncul di mode dev
  - [x] S1-01.4 [FE] `middleware.ts` membaca dan memverifikasi JWT, bukan cookie `role` _(verifikasi dengan `jose`; token habis diarahkan ke `/refresh`)_
  - [x] S1-01.5 [QA] Skenario login, sesi kedaluwarsa, logout, dan brute force _(otomatis (e2e + unit); uji manual QA menyusul)_

#### S1-02 · Otorisasi per peran & per properti (guard API)
**SP:** 8 · **Prioritas:** Must · **Bergantung:** S1-01 · **Ref:** FR-M1-10, BR-19, Analisis bagian 10
- Kriteria penerimaan:
  - Decorator `@RequirePerm('payment.verify')` mengecek izin terhadap **properti record** yang diakses.
  - Query list otomatis difilter berdasarkan cakupan properti pengguna.
  - Staff Bogor yang mengakses invoice Ciledug mendapat 403.
- Task:
  - [x] S1-02.1 [BE] Pindahkan definisi peran dan izin (`lib/roles.ts`) ke modul shared backend
  - [x] S1-02.2 [BE] Buat PermissionGuard dan resolver properti dari parameter atau record _(`@RequirePerm` di controller + `can(user, izin, propertyId)` di service)_
  - [x] S1-02.3 [BE] Helper scope query (`whereInScope`) _(`scopeWhere()`)_
  - [x] S1-02.4 [FE] `RoleProvider` mengambil peran dan penugasan dari `/me` _(dibangun dari klaim JWT di server, tanpa panggilan `/me` tambahan)_
  - [ ] S1-02.5 [QA] Test matriks otomatis: peran × izin × properti (e2e)

#### S1-03 · Kelola pengguna pengelola
**SP:** 5 · **Prioritas:** Must · **Bergantung:** S1-02 · **Ref:** FR-M1-05, FR-M1-09
- Kriteria penerimaan:
  - Super Admin dapat menambah, mengubah, menonaktifkan, dan mereset password pengguna.
  - Pengguna yang dinonaktifkan tidak bisa login, dan token aktifnya dicabut.
  - Semua perubahan tercatat di audit log.
- Task:
  - [x] S1-03.1 [BE] CRUD `/users` beserta validasi email unik
  - [x] S1-03.2 [BE] Undangan/reset password lewat email
  - [x] S1-03.3 [FE] Tabel pengguna dan form "Tambah pengguna" di `/pengaturan`
  - [x] S1-03.4 [QA] Uji CRUD dan uji pengguna nonaktif _(otomatis (e2e))_

#### S1-04 · Penugasan staff per properti
**SP:** 5 · **Prioritas:** Must · **Bergantung:** S1-03 · **Ref:** FR-M1-06, FR-M1-08
- Kriteria penerimaan:
  - Matriks staff × properti × 9 izin tersimpan ke database.
  - Perubahan berlaku setelah token di-refresh (maks. 15 menit) atau saat login ulang.
- Task:
  - [x] S1-04.1 [BE] `PUT /users/:id/assignments` beserta audit before/after
  - [x] S1-04.2 [FE] Hubungkan tabel "Penugasan staff per properti" ke API _(perubahan berlaku seketika (pengguna dimuat ulang tiap request))_
  - [x] S1-04.3 [QA] Uji izin berbeda di dua properti (kasus Andi) _(otomatis (e2e + unit))_

#### S1-05 · Batas maksimal izin peran Staff
**SP:** 3 · **Prioritas:** Should · **Bergantung:** S1-04 · **Ref:** FR-M1-07, T-08
- Kriteria penerimaan:
  - Pemetaan Modul × Aksi ke izin terdokumentasi.
  - Penugasan yang melebihi batas ditolak API dengan pesan yang jelas.
- Task:
  - [x] S1-05.1 [BA] Definisikan pemetaan Modul × Aksi ke izin dan selesaikan T-08 _(T-08 selesai: matriks Modul × Aksi diganti checklist 9 izin staff)_
  - [x] S1-05.2 [BE] `GET/PUT /roles/staff/ceiling` dan validasinya di penugasan
  - [x] S1-05.3 [FE] Hubungkan matriks "Batas maksimal peran Staff"

#### S1-06 · Audit log
**SP:** 5 · **Prioritas:** Must · **Bergantung:** S0-03 · **Ref:** FR-M11-01–05, BR-22
- Kriteria penerimaan:
  - Layanan `audit.record()` menyimpan pengguna, peran, aksi, entitas, data sebelum dan sesudah, properti, dan IP.
  - Role database aplikasi tidak memiliki hak UPDATE/DELETE di tabel audit.
  - Halaman `/audit` bisa dicari, difilter tanggal dan properti, dan dicetak.
- Task:
  - [x] S1-06.1 [BE] Modul audit (service dan interceptor) beserta tabel append-only _(append-only dijaga trigger database; dicatat eksplisit lewat `audit.record(entry, tx)` di transaksi yang sama)_
  - [x] S1-06.2 [BE] `GET /audit-logs` dengan pencarian, filter, dan paginasi
  - [x] S1-06.3 [FE] Hubungkan halaman `/audit` dan tambahkan filter tanggal dan properti
  - [x] S1-06.4 [QA] Pastikan log tidak bisa diubah lewat API maupun role database aplikasi _(otomatis (e2e))_

#### S1-07 · Kerangka approval (core)
**SP:** 5 · **Prioritas:** Must · **Bergantung:** S1-02 · **Ref:** FR-M10-01–03, FR-M10-06, FR-M10-07, T-05
- Kriteria penerimaan:
  - Entitas ApprovalRequest dengan payload JSON, dan registry handler per jenis permintaan (diisi di sprint berikutnya).
  - Pengguna tidak bisa memutuskan permintaannya sendiri.
  - Halaman `/persetujuan` menampilkan permintaan dari API dan bisa menyetujui atau menolak.
- Task:
  - [x] S1-07.1 [BE] `POST /approvals`, `GET /approvals`, `POST /approvals/:id/decide` _(tanpa `POST /approvals` publik: modul domain memakai `ApprovalsService.create()`; ditambah `GET /approvals/summary`)_
  - [x] S1-07.2 [BE] Pola handler: `onApproved` dan `onRejected` per jenis, dijalankan dalam transaksi
  - [x] S1-07.3 [FE] Hubungkan halaman Persetujuan (daftar, catatan, keputusan)
  - [x] S1-07.4 [QA] Uji larangan menyetujui permintaan sendiri dan uji hak `approve` _(otomatis (e2e))_

---

### Sprint 2 — Properti & Kamar
**Sasaran sprint:** Super Admin bisa menambah properti baru lengkap dengan kamarnya, dan staff bisa mengelola status kamar.

#### S2-01 · Daftar & detail properti
**SP:** 3 · **Prioritas:** Must · **Bergantung:** S1-02 · **Ref:** FR-M2-01
- Kriteria penerimaan:
  - `/properti` menampilkan properti dalam cakupan pengguna beserta okupansi yang dihitung dari data kamar.
- Task:
  - [x] S2-01.1 [BE] `GET /properties`, `GET /properties/:id` (termasuk ringkasan okupansi)
  - [x] S2-01.2 [FE] Hubungkan halaman `/properti`
  - [x] S2-01.3 [QA] Uji tampilan per peran _(otomatis (e2e); uji manual QA menyusul)_

#### S2-02 · Tambah properti + kamar otomatis
**SP:** 8 · **Prioritas:** Must · **Bergantung:** S2-01, S2-04 · **Ref:** FR-M2-02–04, FR-M2-08, BR-24
- Kriteria penerimaan:
  - Validasinya sama dengan mockup. Kode properti unik dan tidak bisa diubah.
  - Properti, pengaturan, dan N kamar dibuat dalam **satu transaksi**. Bila gagal, semuanya dibatalkan.
  - Foto properti tersimpan di object storage.
- Task:
  - [x] S2-02.1 [BE] `POST /properties` termasuk pengaturan dan generator nomor kamar (format lantai+urut / urut)
  - [x] S2-02.2 [BE] Validasi server (DTO) dan audit
  - [x] S2-02.3 [FE] Hubungkan form `/properti/baru` dan tampilkan error dari server
  - [x] S2-02.4 [FE] Unggah foto properti
  - [x] S2-02.5 [QA] Uji batas (20 lantai × 50 kamar), kode duplikat, dan rollback _(otomatis (e2e: 20×50 = 1.000 kamar, kode duplikat tanpa data setengah jadi); uji manual QA menyusul)_

#### S2-03 · Edit properti & pengaturan per properti
**SP:** 5 · **Prioritas:** Must · **Bergantung:** S2-01 · **Ref:** FR-M2-05, FR-M2-07, P-01–P-09, T-10
- Kriteria penerimaan:
  - Semua parameter P-01–P-09 bisa diubah, ditambah field baru: masa tenggang denda, batas denda, ambang refund, dan target pendapatan.
  - Perubahan pengaturan finansial tercatat di audit dengan nilai lama dan baru.
  - Tabel "Pengaturan default per properti" menampilkan nilai nyata tiap properti.
- Task:
  - [x] S2-03.1 [BE] `PATCH /properties/:id`, `GET/PUT /properties/:id/settings`
  - [x] S2-03.2 [FE] Form edit properti dan dialog "Ubah pengaturan" _(halaman `/properti/[id]/ubah` (data, pengaturan, tipe kamar))_
  - [x] S2-03.3 [QA] Uji perubahan pengaturan dan audit _(otomatis (e2e))_

#### S2-04 · Master tipe kamar
**SP:** 3 · **Prioritas:** Must · **Bergantung:** S0-03 · **Ref:** FR-M3-08
- Kriteria penerimaan:
  - Tipe kamar per properti dengan luas dan harga default (Standard, Deluxe, Suite) bisa ditambah dan diubah.
- Task:
  - [x] S2-04.1 [BE] CRUD `/room-types` _(termasuk hapus tipe yang tidak dipakai; UI kelola tipe di halaman edit properti)_
  - [x] S2-04.2 [FE] Pemilih tipe di form kamar mengambil data dari API

#### S2-05 · Denah kamar & detail kamar
**SP:** 5 · **Prioritas:** Must · **Bergantung:** S2-01 · **Ref:** FR-M3-01, FR-M3-02
- Kriteria penerimaan:
  - Denah per lantai dengan warna status dan jumlah per status diambil dari API.
  - Panel detail menampilkan penghuni dari kontrak aktif.
- Task:
  - [x] S2-05.1 [BE] `GET /properties/:id/rooms` beserta penghuni aktif
  - [x] S2-05.2 [FE] Hubungkan halaman `/kamar` (tab properti, denah, detail)
  - [ ] S2-05.3 [QA] Uji tampilan HP (grid kamar) dan aksesibilitas tombol kamar

#### S2-06 · Ubah status kamar manual (transisi & riwayat)
**SP:** 5 · **Prioritas:** Must · **Bergantung:** S2-05 · **Ref:** FR-M3-03, BR-08, T-15
- Kriteria penerimaan:
  - Alasan wajib diisi, dan hanya transisi yang diizinkan (Analisis 7.1) yang diterima. Contoh: Occupied → Available ditolak.
  - Riwayat status tersimpan, dan perubahan tercatat di audit log.
- Task:
  - [x] S2-06.1 [BE] `POST /rooms/:id/status` dengan validasi state machine dan tabel RoomStatusHistory _(manual juga boleh Available → Cleaning dan Cleaning → Maintenance; aturan di `room-rules.ts`)_
  - [x] S2-06.2 [FE] Dropdown hanya menampilkan status tujuan yang valid
  - [x] S2-06.3 [QA] Uji semua transisi valid dan tidak valid _(otomatis (unit + e2e))_

#### S2-07 · Tambah kamar (satu / banyak sekaligus)
**SP:** 5 · **Prioritas:** Must · **Bergantung:** S2-04 · **Ref:** FR-M3-06, FR-M3-07, FR-M3-09, BR-23
- Kriteria penerimaan:
  - Mode satu kamar dan banyak sekaligus (maks. 30). Nomor duplikat ditolak, dan lantai harus ≤ jumlah lantai properti.
  - Fasilitas, jenis meter, nomor meter, status awal, dan foto ikut tersimpan.
- Task:
  - [x] S2-07.1 [BE] `POST /rooms` (single dan bulk) dengan validasi
  - [x] S2-07.2 [FE] Hubungkan form `/kamar/baru` beserta pratinjau nomor
  - [x] S2-07.3 [QA] Uji duplikat, batas lantai, dan format nomor `118A` _(otomatis (unit + e2e))_

#### S2-08 · Perubahan harga kamar
**SP:** 3 · **Prioritas:** Must · **Bergantung:** S1-07, S2-05 · **Ref:** FR-M3-05, FR-M3-08, BR-06, BR-07
- Kriteria penerimaan:
  - Owner menyimpan harga baru langsung dengan tanggal berlaku. Peran lain membuat ApprovalRequest bertipe "Perubahan harga".
  - Kontrak yang sedang berjalan tidak berubah harganya.
  - Harga khusus saat tambah kamar tanpa izin `room.price` otomatis diajukan ke Owner.
- Task:
  - [x] S2-08.1 [BE] `POST /rooms/:id/price-changes`, handler approval, dan job penerapan pada tanggal berlaku _(job harian 00.05 WIB (`@nestjs/schedule`); satu approval bisa mencakup banyak kamar)_
  - [x] S2-08.2 [FE] Panel "Ubah harga / Ajukan perubahan harga"
  - [x] S2-08.3 [QA] Uji harga baru tidak mengubah kontrak lama _(otomatis (e2e))_

---

### Sprint 3 — Tenant, Booking & Kontrak
**Sasaran sprint:** staff bisa mendaftarkan tenant dan membuat kontrak tanpa bentrok, sampai kontrak aktif dan kamar Reserved.

#### S3-01 · Daftar, detail & edit tenant (dengan perlindungan data)
**SP:** 5 · **Prioritas:** Must · **Bergantung:** S1-02 · **Ref:** FR-M4-01, FR-M4-02, FR-M4-06, NFR-04
- Kriteria penerimaan:
  - Pencarian (nama, NIK, HP) dan filter status dilakukan di server.
  - NIK dienkripsi di database (dengan kolom hash untuk pencarian) dan ditampilkan tersamar.
  - Akses ke foto KTP tercatat di audit.
- Task:
  - [x] S3-01.1 [BE] `GET /tenants`, `GET/PATCH /tenants/:id`, enkripsi dan hash NIK _(NIK hanya dikirim tersamar 4 digit akhir; foto KTP lewat `GET /tenants/:id/documents/:kind` dan dicatat di audit)_
  - [x] S3-01.2 [FE] Hubungkan halaman `/tenant` (daftar, detail, edit)
  - [x] S3-01.3 [QA] Uji pencarian NIK dan uji bahwa NIK tidak bocor di respons API _(otomatis)_

#### S3-02 · Pendaftaran tenant & cek NIK
**SP:** 5 · **Prioritas:** Must · **Bergantung:** S3-01, S0-07 · **Ref:** FR-M4-03, FR-M4-04, BR-17
- Kriteria penerimaan:
  - Cek NIK lintas properti: NIK terdaftar → tawarkan data yang ada; NIK blacklist → peringatan merah.
  - Foto KTP (kamera belakang) dan foto diri (kamera depan) tersimpan sebagai file privat.
- Task:
  - [x] S3-02.1 [BE] `POST /tenants`, `GET /tenants/check-nik`
  - [x] S3-02.2 [FE] Hubungkan form pendaftaran dengan cek NIK saat mengetik (debounce)
  - [ ] S3-02.3 [QA] Uji di HP: kamera, NIK duplikat, NIK blacklist _(NIK duplikat & blacklist sudah otomatis; kamera HP belum diuji)_

#### S3-03 · Blacklist tenant
**SP:** 3 · **Prioritas:** Must · **Bergantung:** S1-07, S3-01 · **Ref:** FR-M4-05, BR-18
- Kriteria penerimaan:
  - Owner/Super Admin melakukan blacklist langsung dengan alasan.
  - Staff mengajukan dengan alasan dan lampiran bukti (ApprovalRequest "Blacklist").
- Task:
  - [x] S3-03.1 [BE] `POST /tenants/:id/blacklist` dan handler approval
  - [x] S3-03.2 [FE] Tombol "Blacklist" / "Ajukan blacklist" dengan dialog alasan dan bukti
  - [x] S3-03.3 [QA] Uji kedua jalur _(otomatis)_

#### S3-04 · Booking: pilih kamar & cek bentrok
**SP:** 5 · **Prioritas:** Must · **Bergantung:** S2-05, S3-02 · **Ref:** FR-M5-01–04, BR-01
- Kriteria penerimaan:
  - Hanya kamar Available di properti dengan izin `booking.create` yang tampil.
  - Constraint database mencegah dua kontrak aktif pada kamar yang sama di periode tumpang tindih, termasuk saat dua staff menyimpan bersamaan.
- Task:
  - [x] S3-04.1 [BE] `GET /rooms/:id/availability` dan exclusion constraint `tstzrange` di PostgreSQL _(exclusion constraint memakai `daterange [start, end)`, bukan `tstzrange`, karena kolomnya bertipe tanggal)_
  - [x] S3-04.2 [FE] Langkah 1–2 wizard: pilih kamar dan pilih/daftar tenant
  - [x] S3-04.3 [QA] Uji booking bersamaan (race condition) _(otomatis)_

#### S3-05 · Detail kontrak & perhitungan otomatis
**SP:** 5 · **Prioritas:** Must · **Bergantung:** S3-04 · **Ref:** FR-M5-05–07, BR-03–05, T-01, T-13
- Kriteria penerimaan:
  - Sewa mengikuti harga kamar. Deposit, denda, dan jatuh tempo default diambil dari pengaturan properti.
  - Ringkasan dihitung server (BR-03, BR-04) dan sama dengan tampilan di layar.
  - Diskon di atas batas membuat kontrak berstatus "Menunggu Approval".
- Task:
  - [x] S3-05.1 [BE] `POST /contracts` (draft) dan layanan kalkulasi kontrak beserta unit test _(`POST /contracts/preview` untuk ringkasan; kontrak langsung berstatus Hold/Menunggu Approval, tanpa Draft)_
  - [x] S3-05.2 [BE] Handler approval "Diskon" untuk kontrak _(juga approval `BLACKLIST_BOOKING` untuk NIK blacklist, BR-17)_
  - [x] S3-05.3 [FE] Langkah 3 wizard dan ringkasan dari API
  - [x] S3-05.4 [QA] Uji tabel kasus perhitungan (durasi, diskon, fee, deposit) _(otomatis)_

#### S3-06 · Hold kamar & booking fee
**SP:** 5 · **Prioritas:** Must · **Bergantung:** S3-05 · **Ref:** FR-M5-08, BR-02, T-12
- Kriteria penerimaan:
  - Setelah disimpan, kontrak berstatus Hold dengan `hold_until` (default 24 jam) dan hitung mundur tampil.
  - Booking fee bisa dicatat (transfer atau tunai).
  - Job setiap 5 menit membatalkan hold yang kedaluwarsa, kamar kembali Available, dan perubahan tercatat di audit.
- Task:
  - [x] S3-06.1 [BE] Status Hold, `POST /contracts/:id/pay-fee`, dan scheduler pembatalan _(juga `POST /contracts/:id/cancel`)_
  - [x] S3-06.2 [FE] Badge hold beserta hitung mundur dan form pencatatan booking fee
  - [x] S3-06.3 [QA] Uji hold kedaluwarsa (dengan waktu dipercepat) _(otomatis)_

#### S3-07 · PDF kontrak & aktivasi kontrak
**SP:** 5 · **Prioritas:** Must · **Bergantung:** S3-06 · **Ref:** FR-M5-09, FR-M5-10
- Kriteria penerimaan:
  - PDF kontrak dibuat dari template resmi (data tenant, kamar, periode, biaya, tata tertib).
  - Setelah file bertanda tangan diunggah: kontrak menjadi Active dan kamar menjadi Reserved.
  - Layanan PDF bisa dipakai ulang untuk kuitansi dan berita acara.
- Task:
  - [x] S3-07.1 [BE] Layanan PDF bersama (rekomendasi: Playwright/Chromium headless atau pdfmake) _(pdfmake 0.2 dengan font standar Helvetica, tanpa browser headless)_
  - [ ] S3-07.2 [BA] Template kontrak resmi disetujui Owner _(sementara draf di `backend/src/contracts/contract-pdf.ts`)_
  - [x] S3-07.3 [BE] `GET /contracts/:id/pdf`, `POST /contracts/:id/signed`
  - [x] S3-07.4 [FE] Langkah 4 wizard: unduh PDF dan unggah hasil tanda tangan

#### S3-08 · Daftar kontrak & kontrak akan habis
**SP:** 3 · **Prioritas:** Must · **Bergantung:** S3-07 · **Ref:** FR-M5-11, FR-M5-12
- Kriteria penerimaan:
  - Owner melihat daftar kontrak (mode lihat).
  - Panel "Kontrak habis ≤ 30 hari" diambil dari API.
- Task:
  - [x] S3-08.1 [BE] `GET /contracts?expiring=30&property=`
  - [x] S3-08.2 [FE] Hubungkan tampilan "Kontrak" dan panel kontrak akan habis

---

### Sprint 4 — Tagihan & Pembayaran
**Sasaran sprint:** invoice terbit sendiri, pembayaran bisa diverifikasi, dan denda dihitung otomatis.

#### S4-01 · Generator invoice otomatis & invoice pertama
**SP:** 8 · **Prioritas:** Must · **Bergantung:** S3-07, S4-02 · **Ref:** FR-M7-01–03, BR-12, Q-14, Q-16
- Kriteria penerimaan:
  - Saat kontrak aktif, invoice pertama terbit (sewa bulan pertama − diskon + deposit − booking fee).
  - Job harian menerbitkan invoice H-n untuk setiap kontrak berjalan, dengan nomor `INV-{KODE}-{YYMM}-{KAMAR}`.
  - Job bersifat idempoten: dijalankan dua kali tidak membuat invoice ganda.
- Task:
  - [x] S4-01.1 [BE] Entitas Invoice dan InvoiceLine beserta penomoran _(nomor `INV-{KODE}-{YYMM}-{KAMAR}`, ditambah `-2` bila satu kamar punya dua kontrak di bulan yang sama; baris baru `LATE_FEE_WAIVER` dan `CREDIT_NOTE`)_
  - [x] S4-01.2 [BE] Job penerbitan harian (idempoten) dan invoice pertama dari kontrak _(invoice pertama terbit saat kontrak bertanda tangan; job 00.05 WIB menerbitkan H-n, idempoten lewat unique (kontrak, periode), tidak menagih mundur lebih dari 7 hari setelah jatuh tempo)_
  - [x] S4-01.3 [BE] Unit test perhitungan total _(`billing-rules.spec.ts`)_
  - [x] S4-01.4 [QA] Uji pergantian bulan, jatuh tempo tanggal 1 dan 10, serta kontrak yang berakhir di tengah bulan _(otomatis; unit test siklus)_

#### S4-02 · Pencatatan meter listrik & air
**SP:** 5 · **Prioritas:** Must · **Bergantung:** S2-07 · **Ref:** T-03, Q-05
- Kriteria penerimaan:
  - Staff mencatat angka meter akhir per kamar per periode, dengan foto meter.
  - Tagihan dihitung dari selisih kWh × tarif properti. Kamar token prabayar atau "termasuk sewa" dilewati.
  - Ada daftar kamar yang meternya belum dicatat menjelang tanggal terbit invoice.
- Task:
  - [x] S4-02.1 [BE] `POST /meter-readings` dan perhitungan tagihan listrik/air _(`POST /meter-readings` + `GET /meter-readings/sheet`; air = biaya tetap per bulan sampai Q-05 dijawab; catatan yang masuk setelah invoice terbit memperbarui invoice yang belum dibayar)_
  - [x] S4-02.2 [FE] Layar input meter massal per lantai (ramah HP) _(`/tagihan/meter`: tab periode & lantai, filter "belum dicatat", foto meter dari kamera)_
  - [x] S4-02.3 [QA] Uji meter mundur (ditolak) dan kamar tanpa meter _(otomatis)_

#### S4-03 · Daftar & detail invoice
**SP:** 3 · **Prioritas:** Must · **Bergantung:** S4-01 · **Ref:** FR-M7-04, FR-M7-13, FR-M7-14
- Kriteria penerimaan:
  - Tab status beserta jumlahnya dan rincian komponen diambil dari API.
  - Owner dalam mode lihat. Jadwal terbit invoice berikutnya ditampilkan.
- Task:
  - [x] S4-03.1 [BE] `GET /invoices`, `GET /invoices/:id`
  - [x] S4-03.2 [FE] Hubungkan halaman `/tagihan` _(termasuk jadwal terbit invoice berikutnya dan mode lihat Owner)_

#### S4-04 · Verifikasi bukti transfer & pembayaran tunai
**SP:** 5 · **Prioritas:** Must · **Bergantung:** S4-03 · **Ref:** FR-M7-05–07, BR-15, T-16
- Kriteria penerimaan:
  - Bukti transfer (dari staff atas nama tenant) membuat Payment berstatus PENDING dan invoice menjadi Pending.
  - Setujui → Paid. Tolak wajib beralasan, dan status kembali ke Unpaid atau Overdue sesuai tanggal.
  - Pembayaran tunai langsung Paid dengan metode Tunai.
- Task:
  - [x] S4-04.1 [BE] `POST /invoices/:id/payments`, `POST /payments/:id/approve|reject`
  - [x] S4-04.2 [FE] Panel verifikasi (pratinjau bukti, alasan tolak) dan pencatatan tunai
  - [x] S4-04.3 [QA] Uji tolak setelah jatuh tempo (status harus Overdue) _(otomatis)_

#### S4-05 · Overdue & denda harian
**SP:** 5 · **Prioritas:** Must · **Bergantung:** S4-01 · **Ref:** FR-M7-10, BR-13, T-02, Q-01
- Kriteria penerimaan:
  - Job harian (00.05 WIB) menandai Overdue dan menghitung denda sesuai rumus resmi (masa tenggang, batas maksimal).
  - Denda berhenti bertambah saat bukti Pending dan dilanjutkan bila bukti ditolak.
- Task:
  - [x] S4-05.1 [BE] Layanan kalkulasi denda beserta unit test tabel kasus _(rumus sementara sampai Q-01: (hari terlambat − tenggang) × tarif, maks. batas properti; hari selama bukti Pending tidak dihitung)_
  - [x] S4-05.2 [BE] Job Overdue harian (idempoten)
  - [x] S4-05.3 [QA] Verifikasi kasus Dimas (9 hari), Sari (4 hari), dan Andi Saputra _(otomatis; per tanggal kasus: Dimas 9 hari = Rp 450.000, Sari 4 hari = Rp 200.000, Andi Saputra 1 hari = Rp 50.000)_

#### S4-06 · Kuitansi PDF
**SP:** 2 · **Prioritas:** Must · **Bergantung:** S3-07, S4-04 · **Ref:** FR-M7-12
- Kriteria penerimaan:
  - Kuitansi bernomor dibuat otomatis saat invoice Paid dan bisa dicetak atau diunduh.
- Task:
  - [x] S4-06.1 [BE] Template kuitansi dan `GET /invoices/:id/receipt`
  - [x] S4-06.2 [FE] Tombol "Cetak kuitansi"

#### S4-07 · Pembatalan invoice, hapus denda & diskon invoice
**SP:** 5 · **Prioritas:** Must · **Bergantung:** S1-07, S4-03 · **Ref:** FR-M7-08, FR-M7-11, BR-16
- Kriteria penerimaan:
  - Super Admin membatalkan langsung. Staff mengajukan (ApprovalRequest "Pembatalan invoice").
  - "Hapus denda" yang disetujui mengurangi denda invoice sesuai nominal.
- Task:
  - [x] S4-07.1 [BE] `POST /invoices/:id/cancel` dan handler approval (Pembatalan, Hapus denda, Diskon) _(juga `POST /invoices/:id/waive-late-fee` dan `/discount`; Super Admin langsung, staff lewat approval)_
  - [x] S4-07.2 [FE] Tombol "Batalkan", "Ajukan batal", dan "Ajukan hapus denda" dengan alasan _(juga "Ajukan diskon")_
  - [x] S4-07.3 [QA] Uji eksekusi setelah approval _(otomatis)_

#### S4-08 · Credit note
**SP:** 3 · **Prioritas:** Must · **Bergantung:** S4-04 · **Ref:** FR-M7-09, BR-14
- Kriteria penerimaan:
  - Invoice Paid tidak bisa diedit (API menolak). Koreksi dibuat sebagai credit note yang mengurangi invoice berikutnya atau menjadi refund.
- Task:
  - [x] S4-08.1 [BE] `POST /invoices/:id/credit-notes` dan penerapannya ke invoice berikutnya _(hanya Super Admin; nomor `CN-{KODE}-{YYMM}-{urut}`; bila tidak ada invoice berikutnya, menunggu penyelesaian deposit di S5)_
  - [x] S4-08.2 [FE] Dialog "Buat credit note"

---

### Sprint 5 — Check-in / Check-out & Perpanjangan
**Sasaran sprint:** proses serah terima kamar tercatat lengkap dengan foto, dan deposit diselesaikan otomatis.

#### S5-01 · Jadwal check-in & check-out hari ini
**SP:** 3 · **Prioritas:** Must · **Bergantung:** S3-07 · **Ref:** FR-M6-01, T-11
- Kriteria penerimaan:
  - Daftar check-in (kontrak Active yang mulai hari ini) dan check-out (kontrak yang berakhir) per properti.
- Task:
  - [x] S5-01.1 [BE] `GET /inspections/today?property=` _(juga `?days=` untuk N hari ke depan dan jadwal yang terlewat; kontrak yang sudah diperpanjang tidak masuk check-out)_
  - [x] S5-01.2 [FE] Daftar jadwal di `/checkin`, menggantikan tab dengan data tetap

#### S5-02 · Check-in (checklist, foto, syarat)
**SP:** 8 · **Prioritas:** Must · **Bergantung:** S5-01, S4-04 · **Ref:** FR-M6-02–05, BR-09
- Kriteria penerimaan:
  - Item checklist diambil dari fasilitas kamar. Minimal 3 foto.
  - Syarat dicek server: kontrak Active, invoice pertama (deposit) Paid, KTP lengkap.
  - Hasilnya: kamar Occupied dan tenant Active, dalam satu transaksi.
- Task:
  - [x] S5-02.1 [BE] `POST /contracts/:id/checkin` beserta validasi syarat _(syarat: kontrak Active, invoice pertama Paid, KTP + selfie + kontak darurat, kamar siap; `GET` mengembalikan syarat & template checklist; `idempotencyKey` untuk kiriman ulang)_
  - [x] S5-02.2 [FE] Form checklist, unggah banyak foto dari kamera, dan daftar syarat dari API
  - [x] S5-02.3 [QA] Uji syarat belum terpenuhi (deposit belum lunas) dan foto kurang dari 3 _(otomatis)_

#### S5-03 · Berita acara check-in (PDF)
**SP:** 2 · **Prioritas:** Must · **Bergantung:** S5-02 · **Ref:** FR-M6-05
- Kriteria penerimaan:
  - PDF berita acara berisi checklist dan foto tersimpan dan bisa diunduh staff serta tenant.
- Task:
  - [x] S5-03.1 [BE] Template berita acara memakai layanan PDF _(`GET /inspections/:id/pdf`, untuk check-in dan check-out; unduhan tenant menyusul di portal tenant)_

#### S5-04 · Check-out: inspeksi & kalkulator refund
**SP:** 8 · **Prioritas:** Must · **Bergantung:** S5-02 · **Ref:** FR-M6-07, FR-M6-08, BR-10
- Kriteria penerimaan:
  - Inspeksi per item menampilkan kondisi saat check-in, dan biaya kerusakan diisi per item.
  - Tunggakan diambil otomatis dari invoice yang belum Paid.
  - `checkout/preview` mengembalikan perhitungan refund yang sama dengan tampilan.
- Task:
  - [x] S5-04.1 [BE] `POST /contracts/:id/checkout/preview` dan layanan kalkulasi beserta unit test _(denda tunggakan dihitung per hari ini, sama dengan job harian; credit note yang belum terpakai menambah refund)_
  - [x] S5-04.2 [FE] Form inspeksi dan panel perhitungan dari API
  - [x] S5-04.3 [QA] Uji refund positif, nol, dan negatif _(otomatis)_

#### S5-05 · Penyelesaian deposit
**SP:** 5 · **Prioritas:** Must · **Bergantung:** S5-04, S4-01 · **Ref:** FR-M6-09–11, BR-11, T-04, Q-03
- Kriteria penerimaan:
  - Refund di atas ambang memerlukan approval "Refund deposit" sebelum dibayar.
  - Hasil negatif menerbitkan invoice kekurangan.
  - Hasilnya: tenant Checked_out, kamar Cleaning, kontrak Selesai.
- Task:
  - [x] S5-05.1 [BE] `POST /contracts/:id/checkout`, DepositSettlement, dan handler approval refund _(tunggakan ≤ deposit dilunasi dengan metode `DEPOSIT`; bila kurang, invoice kekurangan `…-KRG` jatuh tempo 7 hari dan invoice lama dibatalkan; refund dicatat dibayar lewat `POST /contracts/:id/refund-paid`)_
  - [x] S5-05.2 [FE] Konfirmasi check-out dan status refund
  - [x] S5-05.3 [QA] Uji end-to-end dari booking sampai check-out _(otomatis; booking → TTD di suite kontrak, check-in → check-out di suite inspeksi)_

#### S5-06 · Perpanjangan kontrak (sisi staff)
**SP:** 5 · **Prioritas:** Must · **Bergantung:** S3-08 · **Ref:** FR-M5-11, T-14, Q-07
- Kriteria penerimaan:
  - Tombol "Perpanjang" membuat kontrak lanjutan sesuai kebijakan (harga, deposit dibawa, dokumen).
  - Tidak ada jeda atau tumpang tindih periode, dan invoice berlanjut tanpa putus.
- Task:
  - [x] S5-06.1 [BE] `POST /contracts/:id/renew` (`renewed_from_id`) _(kebijakan sementara sampai Q-07: mulai di tanggal berakhir kontrak lama, harga kamar yang berlaku saat itu, deposit dibawa, tanpa booking fee; job 00.10 WIB melanjutkan kontrak; `GET /contracts/:id/renewal` untuk ketentuan)_
  - [x] S5-06.2 [FE] Dialog perpanjangan dari panel kontrak akan habis _(juga dari panel kontrak berjalan di `/booking`)_
  - [x] S5-06.3 [QA] Uji kesinambungan invoice setelah perpanjangan _(otomatis)_

---

### Sprint 6 — Approval, Dashboard, Laporan & Go-live Fase 1
**Sasaran sprint:** Owner memantau bisnis dari data nyata, dan sistem siap dipakai pengelola.

#### S6-01 · Persetujuan lengkap
**SP:** 5 · **Prioritas:** Must · **Bergantung:** S1-07, S5-05 · **Ref:** FR-M10-01–07
- Kriteria penerimaan:
  - Keenam jenis permintaan dieksekusi otomatis setelah disetujui.
  - Tab Menunggu / Riwayat, lampiran bukti terlihat, dan badge jumlah di menu diambil dari API.
- Task:
  - [x] S6-01.1 [BE] Endpoint jumlah approval yang menunggu dan filter riwayat _(`GET /dashboard/badges`; `GET /approvals?status=DONE&from=&to=` untuk riwayat)_
  - [x] S6-01.2 [FE] Tab riwayat, lampiran, dan badge menu dinamis (menggantikan angka tetap di `roles.ts`)
  - [x] S6-01.3 [QA] Regresi eksekusi keenam jenis approval _(otomatis; eksekusi tiap jenis diuji di suite modulnya, ditambah uji bahwa semua `ApprovalType` punya handler)_

#### S6-02 · Dashboard Owner / Super Admin
**SP:** 5 · **Prioritas:** Must · **Bergantung:** S4-04 · **Ref:** FR-M8-01–05, FR-M8-07, FR-M8-08
- Kriteria penerimaan:
  - KPI okupansi, approval, tunggakan, dan kamar per status, grafik pendapatan 6 bulan dari invoice Paid, serta cincin target dari pengaturan properti.
  - Semua angka mengikuti filter properti.
- Task:
  - [x] S6-02.1 [BE] `GET /dashboard?property=` (agregasi dengan query yang efisien)
  - [x] S6-02.2 [FE] Hubungkan halaman dashboard _(ringkasan keluhan dari API sejak S8-02)_
  - [x] S6-02.3 [QA] Cocokkan angka dashboard dengan laporan _(otomatis)_

#### S6-03 · Dashboard Staff (tugas hari ini)
**SP:** 3 · **Prioritas:** Must · **Bergantung:** S5-01 · **Ref:** FR-M8-06
- Kriteria penerimaan:
  - Agenda berasal dari jadwal check-in/out, bukti menunggu verifikasi, dan kamar yang perlu perhatian.
- Task:
  - [x] S6-03.1 [BE] Endpoint agenda staff _(`GET /dashboard/agenda`)_
  - [x] S6-03.2 [FE] Hubungkan tampilan "Tugas hari ini"

#### S6-04 · Laporan dengan periode & filter properti
**SP:** 8 · **Prioritas:** Must · **Bergantung:** S4-04 · **Ref:** FR-M9-01–03, FR-M9-06, FR-M9-07, T-09
- Kriteria penerimaan:
  - Laporan pendapatan per komponen, okupansi (termasuk historis per bulan), dan tunggakan dengan aging (1–7, 8–30, 31–60, > 60 hari).
  - Filter periode dan properti tersedia. Laporan pendapatan hanya untuk `report.revenue`.
- Task:
  - [x] S6-04.1 [BE] `GET /reports/revenue|occupancy|aging` _(pendapatan diakui di bulan pembayaran; deposit tidak dihitung)_
  - [x] S6-04.2 [BE] Snapshot okupansi harian (untuk laporan historis) _(job 23.55 WIB, tabel `occupancy_snapshots`)_
  - [x] S6-04.3 [FE] Hubungkan halaman `/laporan` dan tambahkan pemilih periode
  - [x] S6-04.4 [QA] Rekonsiliasi angka laporan dengan data invoice _(otomatis)_

#### S6-05 · Ekspor CSV & PDF
**SP:** 3 · **Prioritas:** Must · **Bergantung:** S6-04 · **Ref:** FR-M9-04, FR-M9-05, NFR-14
- Kriteria penerimaan:
  - Ekspor Excel berupa file .xlsx berformat (kop, header, angka Rupiah, total, filter) _(sebelumnya CSV)_. PDF laporan memakai kop Antasena.
- Task:
  - [x] S6-05.1 [BE] `GET /reports/:type/export?format=csv|pdf`
  - [x] S6-05.2 [FE] Tombol "Ekspor Excel" dan "Cetak / PDF" memakai endpoint server

#### S6-06 · Pencarian global
**SP:** 3 · **Prioritas:** Should · **Bergantung:** S4-03 · **Ref:** T-17
- Kriteria penerimaan:
  - Kolom cari di topbar menemukan kamar, tenant, dan invoice dalam cakupan pengguna.
- Task:
  - [x] S6-06.1 [BE] `GET /search?q=`
  - [x] S6-06.2 [FE] Dropdown hasil pencarian dengan navigasi keyboard _(juga pintasan `/`)_

#### S6-07 · UAT Fase 1 & perbaikan bug
**SP:** 5 · **Prioritas:** Must · **Bergantung:** S6-01–S6-05 · **Ref:** Analisis bagian 16
- Kriteria penerimaan:
  - Skenario UAT dijalankan Owner dan 2 staff. Tidak ada bug kritis atau tinggi yang tersisa.
- Task:
  - [x] S6-07.1 [QA] Susun skenario UAT per peran _(`docs/uat-fase-1.md`)_
  - [ ] S6-07.2 [BA] Fasilitasi sesi UAT dan catat temuan
  - [ ] S6-07.3 [BE] Perbaiki bug hasil UAT (backend)
  - [ ] S6-07.4 [FE] Perbaiki bug hasil UAT (frontend)

#### S6-08 · Persiapan go-live: migrasi data & pelatihan
**SP:** 5 · **Prioritas:** Must · **Bergantung:** S6-07 · **Ref:** —
- Kriteria penerimaan:
  - Data nyata (properti, kamar, tenant aktif, kontrak berjalan, saldo tunggakan) termigrasi dan diverifikasi.
  - Staff dan Owner sudah dilatih, panduan singkat tersedia, dan lingkungan produksi siap.
- Task:
  - [x] S6-08.1 [BA] Template Excel pengumpulan data dari pengelola _(CSV yang dibuka di Excel, tanpa dependensi baru: `docs/migrasi/template/`)_
  - [x] S6-08.2 [BE] Script impor dan validasi data _(`npm run data:import`, dry-run lalu `--commit`; lihat `docs/migrasi/README.md`)_
  - [ ] S6-08.3 [DevOps] Siapkan produksi, monitoring, alert, dan rencana rollback _(runbook tersedia di `docs/go-live-runbook.md`; production belum disiapkan)_
  - [ ] S6-08.4 [BA] Pelatihan dan panduan pengguna (staff, Owner) _(panduan tersedia di `docs/panduan-pengguna.md`; sesi pelatihan belum dilakukan)_
---

### Sprint 7 — Portal Penghuni & Notifikasi
**Sasaran sprint:** penghuni membayar dan memantau tagihan dari HP, dan semua pihak menerima notifikasi.

#### S7-01 · Login tenant dengan OTP WhatsApp
**SP:** 5 · **Prioritas:** Must · **Bergantung:** S7-02 · **Ref:** FR-M1-02, Q-10
- Kriteria penerimaan:
  - OTP 6 digit berlaku 5 menit, maksimal 3 kali kirim ulang per jam, dan nomor harus milik tenant dengan kontrak aktif.
- Task:
  - [x] S7-01.1 [BE] `POST /auth/otp/request`, `/auth/otp/verify` beserta rate limit _(OTP 6 digit, 5 menit, 3 kirim/jam per nomor + 20/jam per IP, 5 kali salah; respons sama untuk nomor tidak terdaftar; token `typ: 'tenant'`)_
  - [x] S7-01.2 [FE] Alur login tenant di `/login` _(tab Penghuni di `/login`; demo cookie penghuni dihapus)_
  - [x] S7-01.3 [QA] Uji OTP kedaluwarsa, salah, dan spam _(otomatis)_

#### S7-02 · Integrasi WhatsApp gateway
**SP:** 5 · **Prioritas:** Must · **Bergantung:** S0-01 · **Ref:** Analisis bagian 12
- Kriteria penerimaan:
  - Layanan notifikasi berbasis antrian dengan retry, template pesan disetujui, dan log pengiriman tersimpan.
- Task:
  - [ ] S7-02.1 [BA] Daftarkan template pesan WhatsApp (OTP, invoice, verifikasi, tiket) _(daftar template + parameter siap di `docs/notifikasi.md`; pendaftaran menunggu penyedia Q-10)_
  - [x] S7-02.2 [BE] Modul notifikasi (queue BullMQ/Redis) dan adapter penyedia WA _(antrean memakai tabel `notifications` di PostgreSQL (outbox + job tiap menit, retry 1/5/15/60 menit), bukan BullMQ/Redis; adapter `log` dan `http` generik sampai Q-10)_
  - [ ] S7-02.3 [DevOps] Redis dan secret penyedia WA _(Redis tidak diperlukan karena antrean memakai PostgreSQL; secret WA menunggu Q-10, kunci VAPID lihat `docs/notifikasi.md`)_

#### S7-03 · Portal: beranda & kontrak
**SP:** 3 · **Prioritas:** Must · **Bergantung:** S7-01 · **Ref:** FR-M13-01, FR-M13-04, FR-M13-07
- Kriteria penerimaan:
  - Data di `/portal` dan `/portal/kontrak` milik tenant yang login, dan PDF kontrak bisa diunduh.
  - Tenant tidak bisa mengakses data tenant lain (diuji).
- Task:
  - [x] S7-03.1 [BE] `GET /portal/me`, `GET /portal/contract` _(juga `GET /portal/contract/pdf`)_
  - [x] S7-03.2 [FE] Hubungkan beranda portal dan halaman kontrak

#### S7-04 · Portal: tagihan & unggah bukti
**SP:** 5 · **Prioritas:** Must · **Bergantung:** S7-03, S4-04 · **Ref:** FR-M13-02, FR-M13-03, T-24
- Kriteria penerimaan:
  - Instruksi transfer memakai rekening dari pengaturan properti.
  - Unggah bukti → Pending, dan staff mendapat notifikasi. Kuitansi bisa diunduh.
- Task:
  - [x] S7-04.1 [BE] `GET /portal/invoices`, `POST /portal/invoices/:id/proof` _(juga presign/confirm khusus portal dan kuitansi PDF)_
  - [x] S7-04.2 [FE] Hubungkan halaman `/portal/tagihan`
  - [x] S7-04.3 [QA] Uji alur tenant bayar sampai staff verifikasi _(otomatis)_

#### S7-05 · Portal: ajukan perpanjangan
**SP:** 2 · **Prioritas:** Should · **Bergantung:** S5-06, S7-03 · **Ref:** FR-M5-13
- Kriteria penerimaan:
  - Pengajuan masuk ke staff properti dan tampil di panel kontrak akan habis.
- Task:
  - [x] S7-05.1 [BE] `POST /portal/contract/renewal`
  - [x] S7-05.2 [FE] Tombol "Ajukan perpanjangan" dan statusnya _(staff melihat pengajuan di panel kontrak & daftar kontrak akan habis)_

#### S7-06 · Web Push & notifikasi in-app
**SP:** 8 · **Prioritas:** Should · **Bergantung:** S7-02 · **Ref:** FR-PWA-04, T-17, Analisis bagian 12
- Kriteria penerimaan:
  - Ikon lonceng menampilkan notifikasi nyata (jumlah belum dibaca, tandai sudah dibaca).
  - Push terkirim untuk peristiwa di matriks notifikasi (bukti masuk, approval baru, tiket baru).
  - Pengguna bisa mengizinkan atau menolak push di perangkatnya.
- Task:
  - [x] S7-06.1 [BE] Kunci VAPID, `POST /push/subscribe`, dan pengiriman push
  - [x] S7-06.2 [BE] `GET /notifications`, `POST /notifications/:id/read` _(juga `GET /notifications/unread-count`, `POST /notifications/read-all`)_
  - [x] S7-06.3 [FE] Handler push di service worker dan panel notifikasi (lonceng) _(push dilepas saat logout)_
  - [ ] S7-06.4 [QA] Uji push di Android, desktop, dan iOS (PWA terpasang) _(pengiriman push diuji otomatis dengan layanan palsu; uji di perangkat nyata belum)_

#### S7-07 · Notifikasi tagihan terjadwal
**SP:** 3 · **Prioritas:** Must · **Bergantung:** S7-02, S4-05 · **Ref:** Analisis bagian 12
- Kriteria penerimaan:
  - WA terkirim ke tenant saat invoice terbit, H-1 jatuh tempo, saat Overdue, dan saat bukti disetujui atau ditolak.
- Task:
  - [x] S7-07.1 [BE] Pemicu notifikasi di job invoice, denda, dan verifikasi _(invoice terbit, H-1, Overdue, bukti disetujui/ditolak, pembayaran tunai; sekali per invoice untuk yang terjadwal)_
  - [x] S7-07.2 [QA] Uji isi pesan dan waktu kirim _(otomatis untuk isi template dan pemicu; uji di WhatsApp asli menunggu Q-10)_

---

### Sprint 8 — Keluhan, Offline & Hardening
**Sasaran sprint:** laporan kerusakan berjalan end-to-end, staff bisa bekerja saat sinyal lemah, dan sistem siap rilis Fase 2.

#### S8-01 · Tiket: API & laporan dari portal
**SP:** 5 · **Prioritas:** Must · **Bergantung:** S7-03 · **Ref:** FR-M12-01–03
- Kriteria penerimaan:
  - `localStorage` di `lib/tickets.ts` diganti API. Kategori, urgensi, kunjungan, izin masuk, dan foto/video tersimpan.
  - `sla_due_at` dihitung dari urgensi, dan staff dengan `ticket.handle` menerima notifikasi.
- Task:
  - [x] S8-01.1 [BE] `POST/GET /portal/tickets`, entitas Ticket dan TicketUpdate
  - [x] S8-01.2 [FE] Hubungkan `/portal/laporan`
  - [x] S8-01.3 [QA] Uji laporan dengan lampiran video _(otomatis di `backend/test/tickets.e2e-spec.ts`: foto + video 30 MB, tolak > 50 MB; unggah dari HP diulang di UAT F)_

#### S8-02 · Tiket: penanganan staff
**SP:** 5 · **Prioritas:** Must · **Bergantung:** S8-01 · **Ref:** FR-M12-04–07, FR-M12-09, BR-20
- Kriteria penerimaan:
  - Penugasan hanya ke staff yang punya `ticket.handle` di properti tiket.
  - Catatan staff terlihat oleh tenant, dan timeline lengkap. KPI di halaman keluhan diambil dari API.
- Task:
  - [x] S8-02.1 [BE] `GET /tickets`, `PATCH /tickets/:id`, `POST /tickets/:id/updates`
  - [x] S8-02.2 [FE] Hubungkan halaman `/keluhan` dan ringkasan di dashboard
  - [x] S8-02.3 [QA] Uji alur tenant → staff → tenant _(e2e: lapor → tugaskan → catatan terlihat penghuni → selesai → nilai)_

#### S8-03 · Tiket: rating, buka kembali & tutup otomatis
**SP:** 3 · **Prioritas:** Must · **Bergantung:** S8-02 · **Ref:** FR-M12-08, BR-21, T-20, Q-15
- Kriteria penerimaan:
  - Rating 1–5 menutup tiket, dan "Masih bermasalah" mengembalikan status ke Diproses.
  - Tiket Selesai tanpa respons tertutup otomatis setelah N hari.
- Task:
  - [x] S8-03.1 [BE] `POST /tickets/:id/rating|reopen` dan job tutup otomatis _(endpoint penghuni ada di `/portal/tickets/:id/rating|reopen`; N = `TICKET_AUTO_CLOSE_DAYS`, default 3 hari sampai Q-15 diputuskan)_
  - [x] S8-03.2 [FE] Hubungkan rating dan tombol buka kembali di portal

#### S8-04 · SLA, eskalasi & tautan ke status kamar
**SP:** 5 · **Prioritas:** Should · **Bergantung:** S8-02, S2-06 · **Ref:** FR-M12-10, FR-M12-11, T-19
- Kriteria penerimaan:
  - Tiket yang melewati SLA diberi tanda merah, dan eskalasi push/WA dikirim ke PIC dan Owner.
  - Dari tiket, staff bisa langsung mengubah kamar ke Maintenance (dengan alasan otomatis berisi nomor tiket).
- Task:
  - [x] S8-04.1 [BE] Job pengecekan SLA dan notifikasi eskalasi
  - [x] S8-04.2 [BE] Aksi "Jadikan Maintenance" dari tiket
  - [x] S8-04.3 [FE] Penanda SLA dan tombol status kamar di detail tiket

#### S8-05 · Sinkronisasi offline check-in/out
**SP:** 8 · **Prioritas:** Should · **Bergantung:** S5-02, S5-04 · **Ref:** FR-M6-06, FR-PWA-03, NFR-09
- Kriteria penerimaan:
  - Checklist dan foto disimpan di IndexedDB saat offline, lalu terkirim otomatis saat online, dengan indikator "menunggu sinkron".
  - Pengiriman idempoten: data yang terkirim ulang tidak membuat check-in ganda.
- Task:
  - [x] S8-05.1 [FE] Antrian offline (IndexedDB) dan Background Sync di `sw.js`
  - [x] S8-05.2 [BE] Idempotency key di endpoint check-in/out _(kunci sudah ada sejak S5; kini aman untuk kiriman bersamaan dan menolak kunci yang dipakai ulang untuk kontrak/jenis lain)_
  - [ ] S8-05.3 [QA] Uji mode pesawat, sinyal putus di tengah unggah, dan sinkron ulang _(skenario siap di `docs/uat-fase-2.md` bagian G; belum diuji di perangkat)_

#### S8-06 · Riwayat tenant
**SP:** 3 · **Prioritas:** Should · **Bergantung:** S5-05 · **Ref:** FR-M4-07
- Kriteria penerimaan:
  - Tombol "Riwayat" menampilkan kontrak, kamar, pembayaran, keluhan, dan check-in/out tenant.
- Task:
  - [x] S8-06.1 [BE] `GET /tenants/:id/history`
  - [x] S8-06.2 [FE] Panel riwayat (timeline) di halaman tenant

#### S8-07 · Hardening keamanan & kinerja
**SP:** 5 · **Prioritas:** Must · **Bergantung:** — · **Ref:** NFR-03, NFR-07, NFR-08
- Kriteria penerimaan:
  - Hasil pemeriksaan OWASP Top 10 sudah ditindaklanjuti.
  - Load test 50 pengguna bersamaan dengan respons p95 < 500 ms.
  - Uji restore backup berhasil.
- Task:
  - [ ] S8-07.1 [QA] Pemeriksaan keamanan (OWASP ZAP, uji IDOR lintas properti/tenant) _(IDOR file privat ditemukan dan diperbaiki, uji lintas properti/tenant otomatis di e2e; audit kode 22-12-2026: Next 14.2.35, security header + CSP, rate limit global, cek magic bytes unggahan; pemindaian OWASP ZAP di staging belum dijalankan)_
  - [x] S8-07.2 [DevOps] Load test (k6) dan optimasi query/indeks _(lokal: 50 VU × 30 detik, p95 53 ms, 0 error, lihat `docs/keamanan-kinerja.md`; ulangi skrip k6 `backend/scripts/load/k6-api.js` di staging)_
  - [x] S8-07.3 [DevOps] Latihan restore backup dan dokumentasi prosedur _(latihan di Docker lokal berhasil, prosedur di `docs/backup-restore.md`; ulangi di production setelah backup penyedia aktif)_

#### S8-08 · UAT Fase 2 & rilis
**SP:** 3 · **Prioritas:** Must · **Bergantung:** S8-01–S8-07 · **Ref:** —
- Kriteria penerimaan:
  - UAT dengan beberapa penghuni nyata (pilot) lulus. Portal dibuka untuk semua penghuni beserta panduan memasang aplikasi.
- Task:
  - [ ] S8-08.1 [QA] UAT portal dan keluhan dengan penghuni pilot _(skenario di `docs/uat-fase-2.md`; menunggu penghuni pilot)_
  - [ ] S8-08.2 [BA] Pengumuman ke penghuni dan panduan pasang PWA (Android/iPhone) _(teks pengumuman dan panduan pasang PWA siap di `docs/pengumuman-portal-penghuni.md`; belum dikirim)_

---

## 5. Backlog Lanjutan (Fase 3 — belum dijadwalkan)

Diurutkan berdasarkan perkiraan nilai bisnis. Akan di-refine setelah Fase 2.

| ID | Item | SP | Prioritas | Ref |
|---|---|--:|---|---|
| B-01 | Payment gateway (Virtual Account / QRIS) dengan rekonsiliasi otomatis | 13 | Could | T-21, Q-09 |
| B-02 | Tanda tangan elektronik tersertifikasi untuk kontrak | 8 | Could | Q-11 |
| B-03 | Sewa harian/mingguan (booking per malam, invoice harian) | 13 | Could | T-07, Q-06 |
| B-04 | Pencatatan pengeluaran operasional & laporan laba-rugi per properti | 13 | Could | Analisis 2.2 |
| B-05 | Staff mengajukan perubahan harga kamar yang sudah ada | 2 | Could | T-18 |
| B-06 | Tagihan tambahan (laundry, parkir mobil, tamu menginap) | 5 | Could | Q-16 |
| B-07 | Satu tenant menyewa beberapa kamar sekaligus | 5 | Could | Q-13 |

---

## 6. Risiko & Mitigasi

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Keputusan bisnis (bagian 3) terlambat | Story tidak Ready dan sprint bergeser | Batas jawaban per Q, dibahas di sprint review; PO menindaklanjuti setiap minggu |
| Rumus denda/refund berubah setelah dibangun | Pengerjaan ulang logika finansial | Rumus disimpan sebagai parameter properti, dan unit test tabel kasus disetujui Owner |
| Persetujuan template WhatsApp lama | Sprint 7 terhambat | Ajukan template sejak Sprint 5; siapkan fallback notifikasi via email atau in-app |
| Data lama tidak rapi saat migrasi | Go-live tertunda | Template pengumpulan data dibagikan sejak Sprint 4 |
| Libur Idulfitri di Sprint 4 | Kapasitas turun | Sprint 4 dibuat 3 minggu; tidak ada rilis produksi selama cuti bersama |
| PWA di iOS terbatas (push hanya bila aplikasi terpasang) | Notifikasi penghuni iPhone tidak sampai | WhatsApp tetap menjadi kanal utama untuk tenant |
