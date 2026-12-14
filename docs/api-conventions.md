# Konvensi API — Antasena Smart Kost

Disepakati tim backend dan frontend (S0-05). Berlaku untuk semua endpoint di `backend/`.
Dokumentasi interaktif: `http://localhost:4000/docs` (Swagger, non-produksi). Spesifikasi mentah: [`backend/openapi.json`](../backend/openapi.json).

## 1. URL & versi
- Prefix: `/api/v1/...`. Versi baru (`/api/v2`) hanya untuk perubahan yang tidak kompatibel.
- Nama resource jamak, kebab-case: `/properties`, `/room-types`, `/audit-logs`.
- Aksi yang bukan CRUD memakai sub-path kata kerja: `POST /payments/:id/approve`, `POST /contracts/:id/checkin`.
- ID memakai UUID. Nomor bisnis (`INV-BGR-2612-101`, `AP-031`) adalah field, bukan ID URL.

## 2. Format respons

**Sukses**
```json
{ "data": { "id": "…", "name": "Kost Living Bogor" } }
```
**Daftar berhalaman**
```json
{ "data": [ … ], "meta": { "page": 1, "pageSize": 20, "total": 48, "totalPages": 3 } }
```
**Gagal**
```json
{ "error": { "code": "VALIDATION_FAILED", "message": "Data yang dikirim tidak valid.", "details": ["size must not be less than 1"], "requestId": "…" } }
```

Backend membungkus respons otomatis (`ResponseInterceptor`, `HttpExceptionFilter`). Controller cukup mengembalikan objek, atau `paginate(items, total, query)` untuk daftar.

## 3. Kode status & kode error

| HTTP | `error.code` | Kapan |
|---|---|---|
| 200 / 201 / 204 | — | Sukses (201 untuk membuat data, 204 tanpa isi) |
| 401 | `UNAUTHENTICATED` | Belum login / sesi habis → frontend mengarahkan ke `/login` |
| 403 | `FORBIDDEN` | Login, tetapi tidak punya izin di properti data tersebut |
| 404 | `NOT_FOUND` | Data tidak ada **atau** di luar cakupan pengguna (jangan bocorkan keberadaannya) |
| 409 | `CONFLICT` / kode bisnis | Bentrok data: nilai unik, kamar sudah dipesan, status tidak bisa berubah |
| 422 | `VALIDATION_FAILED` / kode bisnis | Input tidak valid; `details` berisi daftar pesan |
| 429 | `TOO_MANY_REQUESTS` | Rate limit (login, OTP) |
| 500 | `INTERNAL_ERROR` | Kesalahan server; detail hanya di log |

Error bisnis memakai `AppException` dengan kode SCREAMING_SNAKE_CASE yang stabil, misalnya:
```ts
throw new AppException(409, 'ROOM_NOT_AVAILABLE', 'Kamar 205 sudah dipesan pada periode tersebut.');
```
Frontend bercabang berdasarkan `code`, **bukan** teks `message`. `message` ditulis dalam bahasa Indonesia dan boleh ditampilkan langsung ke pengguna.

Daftar kode bisnis yang sudah dipakai:

| Kode | Modul |
|---|---|
| `FILE_REJECTED`, `FILE_NOT_UPLOADED` | Files |
| `UNAUTHENTICATED` (401), `SESSION_EXPIRED` (401), `SESSION_REVOKED` (401), `ACCOUNT_INACTIVE` (401/403), `INVALID_CREDENTIALS` (401), `LOGIN_LOCKED` (429), `TOKEN_INVALID` (400) | Auth |
| `FORBIDDEN` (403) | Otorisasi (izin tidak dimiliki di properti terkait) |
| `EMAIL_TAKEN` (409), `SELF_LOCKOUT`, `LAST_SUPERADMIN`, `NOT_STAFF`, `DUPLICATE_PROPERTY`, `PROPERTY_NOT_FOUND`, `PERMISSION_ABOVE_CEILING` (422) | Pengguna & hak akses |
| `SELF_APPROVAL` (403), `ALREADY_DECIDED` (409) | Persetujuan |
| `PROPERTY_CODE_TAKEN` (409), `PIC_INVALID`, `FLOORS_BELOW_ROOMS` (422) | Properti |
| `ROOM_NUMBER_TAKEN`, `ROOM_TYPE_IN_USE`, `PRICE_CHANGE_PENDING` (409), `ROOM_TYPE_INVALID`, `FLOOR_OUT_OF_RANGE`, `INVALID_TRANSITION`, `PRICE_UNCHANGED`, `EFFECTIVE_DATE_PAST` (422) | Kamar & harga |
| `FILE_INVALID` (422) | File yang dilampirkan belum terunggah atau peruntukannya salah |
| `NIK_TAKEN`, `PHONE_TAKEN`, `ALREADY_BLACKLISTED`, `BLACKLIST_PENDING` (409), `EVIDENCE_REQUIRED` (422) | Tenant & blacklist (`NIK_TAKEN` membawa `details.tenantId`) |
| `ROOM_NOT_AVAILABLE`, `ROOM_BOOKED`, `BOOKING_FEE_UNPAID`, `HOLD_EXPIRED`, `INVALID_CONTRACT_STATE` (409), `START_DATE_PAST`, `CONTRACT_INVALID`, `TENANT_INVALID`, `NO_BOOKING_FEE` (422) | Booking & kontrak (`ROOM_BOOKED` membawa `details.conflicts`) |
| `FILE_RESTRICTED` (403) | Foto KTP/selfie dibuka lewat `GET /tenants/:id/documents/:kind`, bukan `/files/:id/url` |
| `INVALID_INVOICE_STATE`, `PAYMENT_PENDING`, `PAYMENT_DECIDED`, `APPROVAL_PENDING` (409), `PROOF_REQUIRED`, `AMOUNT_TOO_HIGH`, `NO_LATE_FEE` (422) | Tagihan & pembayaran (`AMOUNT_TOO_HIGH` membawa `details.max`) |
| `METER_LOCKED`, `INVOICE_LOCKED` (409), `METER_BACKWARDS`, `METER_NOT_BILLED`, `TARIFF_NOT_SET`, `START_REQUIRED`, `PERIOD_OUT_OF_RANGE` (422) | Pencatatan meter (`METER_BACKWARDS` membawa `details.startKwh`) |
| `ALREADY_CHECKED_IN`, `CONTRACT_RENEWED`, `PAYMENT_PENDING`, `NO_REFUND`, `REFUND_PAID`, `APPROVAL_PENDING`, `REFUND_REJECTED` (409), `PHOTOS_REQUIRED`, `CHECKIN_REQUIREMENTS`, `CHECKLIST_INCOMPLETE` (422) | Check-in / check-out (`CHECKIN_REQUIREMENTS` membawa `details.failed`, `CHECKLIST_INCOMPLETE` membawa `details.missing/unknown/duplicate`) |
| `ALREADY_RENEWED`, `TENANT_BLACKLISTED` (409) | Perpanjangan kontrak |
| `PERIOD_INVALID` (422) | Laporan: `from` > `to` atau rentang > 24 bulan |
| `OTP_INVALID`, `OTP_EXPIRED` (401), `OTP_RATE_LIMITED` (429), `OTP_SEND_FAILED` (503) | Login penghuni (`OTP_INVALID` membawa `details.remaining`, `OTP_RATE_LIMITED` membawa `details.retryAfter` dalam detik) |
| `RENEWAL_REQUESTED` (409) | Portal: pengajuan perpanjangan sudah dikirim |
| `PUSH_DISABLED` (409) | Kunci VAPID belum diisi di server |
| `NOT_CHECKED_IN`, `TICKET_NOT_RESOLVED` (409) | Portal keluhan: penghuni belum check-in (kontrak belum `RUNNING`); nilai/buka kembali hanya untuk keluhan `RESOLVED` |
| `TICKET_CLOSED`, `ROOM_ALREADY_MAINTENANCE` (409), `ASSIGNEE_INVALID`, `NOTHING_TO_UPDATE`, `INVALID_TRANSITION` (422) | Penanganan keluhan (petugas harus Staff dengan izin `ticket.handle` di properti itu) |
| `IDEMPOTENCY_KEY_REUSED` (409) | Check-in/out: `idempotencyKey` sudah dipakai untuk kontrak atau jenis inspeksi lain |
| `FILE_REJECTED` (422) | Portal: tipe atau ukuran file tidak sesuai `purpose` |

Tambahkan baris setiap kali membuat kode baru.

## 4. Paginasi, pencarian & filter
- Query standar (`ListQueryDto`): `page` (mulai 1), `pageSize` (default 20, maks. 100), `q` (pencarian), `property` (UUID satu properti).
- Tanpa `property`, hasil mencakup **semua properti dalam cakupan pengguna** (BR-19). Filter cakupan diterapkan di server, tidak pernah dipercayakan ke klien.
- Filter lain memakai nama field: `?status=OVERDUE&from=2026-12-01&to=2026-12-31`.
- Urutan: `?sort=dueDate` / `?sort=-createdAt` (minus = menurun).

## 5. Tipe data

| Jenis | Format | Contoh |
|---|---|---|
| Uang | **integer Rupiah**, tanpa desimal dan tanpa format | `1500000` |
| Instant waktu | ISO-8601 UTC | `"2026-12-09T01:40:00.000Z"` |
| Tanggal kalender | `YYYY-MM-DD`, dimaknai WIB | `"2026-12-01"` |
| Periode tagihan | `YYMM` | `"2612"` |
| Enum | UPPER_SNAKE_CASE (sama dengan Prisma) | `"OVERDUE"`, `"CHECKED_OUT"` |
| NIK | Tidak pernah dikirim utuh di respons daftar; tampilan tersamar `3271********0012` | |

- Semua aturan "hari ini", jatuh tempo, dan denda dihitung dalam **Asia/Jakarta** (`src/common/time/jakarta.ts`), bukan zona server.
- Frontend memformat tampilan: `rupiah()` di `lib/format.ts`, tanggal `DD-MM-YYYY`.
- Label bahasa Indonesia untuk enum (mis. `OVERDUE` → "Terlambat") ada di frontend, bukan di API.

## 6. Autentikasi & otorisasi
- **Sesi pengguna internal** (S1-01): `POST /auth/login` `{ email, password }` mengirim tiga cookie:
  - `at`: JWT akses, httpOnly, path `/`, berlaku 15 menit. Klaim: `sub`, `role`, `name`, `props` (`[{ c: kodeProperti, p: izin[] }]`) untuk routing di middleware frontend.
  - `rt`: refresh token acak, httpOnly, path `/api/v1/auth`, berlaku 8 jam. Dirotasi setiap `POST /auth/refresh`; token lama yang dipakai ulang mencabut **semua** sesi pengguna (`SESSION_REVOKED`).
  - `sid`: penanda (bukan rahasia) agar middleware tahu sesi bisa di-refresh.
- `GET /auth/me` → profil + properti & izin efektif. `POST /auth/logout` → 204. `POST /auth/password` `{ token, password }` untuk undangan & reset (token sekali pakai: undangan 72 jam, reset 2 jam).
- Login gagal 5× dalam 15 menit mengunci akun sementara (`LOGIN_LOCKED`, 429); ambang per IP 4× lebih longgar karena IP kantor dipakai bersama.
- Frontend memanggil API dengan `credentials: 'include'`; saat menerima 401, `lib/api/client.ts` mencoba `POST /auth/refresh` sekali lalu mengulang request.
- **Semua endpoint wajib login** kecuali yang ditandai `@Public()` (health, login, refresh, logout, password).
- Izin: `@RequirePerm('izin')` di controller memastikan pengguna memiliki izin itu di **setidaknya satu** properti. Pemeriksaan per data dilakukan di service:
  - `can(user, izin, propertyId)` untuk satu data;
  - `scopeWhere(user, ?property, izin)` sebagai klausa `where` Prisma untuk daftar.
- Pengguna dan penugasannya dimuat ulang dari database di setiap request, sehingga perubahan izin dan penonaktifan akun berlaku seketika.
- Batas izin Staff (`/roles/staff/ceiling`): penugasan tidak boleh melebihi batas; menurunkan batas memangkas penugasan yang ada.

## 7. File
1. `POST /files/presign` `{ purpose, fileName, contentType, size }` → `{ fileId, url, fields, expiresAt }`
2. Klien `POST` multipart ke `url` dengan semua `fields`, lalu field `file` paling akhir. Storage menolak tipe/ukuran yang tidak sesuai.
3. `POST /files/:id/confirm` → server memastikan objek ada.
4. Simpan `fileId` di entitas terkait (mis. `ktpPhotoId`). Tampilkan lewat `GET /files/:id/url` (berlaku 5 menit).

Aturan tipe dan ukuran per `purpose` ada di `backend/src/files/file-rules.ts`. Saat menyimpan entitas, backend memeriksa setiap `fileId` dengan `FilesService.assertAttachable(ids, purpose)`: file harus sudah dikonfirmasi dan `purpose`-nya cocok. Di frontend cukup memakai `uploadFile()` atau komponen `<FileUpload>`.

## 8. Audit
Setiap endpoint yang mengubah data penting (daftar di FR-M11-02) wajib mencatat audit log dengan nilai sebelum dan sesudah lewat `AuditService.record(entry, tx)` **di dalam transaksi yang sama** dengan perubahannya. Field rahasia (hash password/token, NIK terenkripsi) otomatis disembunyikan.

Tabel `audit_logs` bersifat append-only: trigger database menolak `UPDATE`, `DELETE`, dan `TRUNCATE`. Hanya seed development yang boleh mengosongkannya (`set_config('app.allow_audit_purge','on',true)`).

## 8a. Status kamar & harga
- Status kamar hanya berubah lewat `RoomsService.applyStatus(tx, room, to, reason, actor)`, yang juga menulis riwayat status dan audit. Modul booking, check-in, dan check-out memanggilnya dengan `actor = null` (tercatat sebagai "Sistem").
- Transisi manual yang diizinkan ada di `backend/src/rooms/room-rules.ts` (`manualTargets`). API denah mengirim `allowedTransitions` per kamar, jadi frontend tidak perlu menyalin aturannya.
- Perubahan harga disimpan sebagai `PriceChange` dan diterapkan ke kamar pada tanggal berlaku oleh job harian 00.05 WIB (atau langsung bila tanggalnya hari ini). Harga sewa kontrak dikunci di kontrak, sehingga kontrak berjalan tidak terpengaruh (BR-06).

## 8b. Persetujuan
Permintaan persetujuan **tidak** dibuat lewat endpoint umum. Modul domain memanggil `ApprovalsService.create(actor, input, tx)` dan mendaftarkan eksekutor dengan `approvals.register(type, { onApproved, onRejected? })`. Eksekutor dijalankan dalam transaksi keputusan: bila gagal, keputusan ikut batal.
- Pengaju tidak bisa memutus permintaannya sendiri (`SELF_APPROVAL`).
- Super Admin boleh memutus selama `APPROVAL_ALLOW_SUPERADMIN=true` (default, menunggu keputusan Q-04).
- Setiap keputusan dicatat di audit log dan mengirim notifikasi in-app ke pengaju.

## 8c. Tenant, booking & kontrak
- **NIK** disimpan terenkripsi (AES-256-GCM) dengan kolom hash (HMAC) untuk cari & cek unik. API hanya mengirim `nikMasked` (4 digit akhir); NIK lengkap hanya muncul di PDF kontrak, yang unduhannya dicatat di audit. Akses foto KTP/selfie juga dicatat ("Lihat foto KTP").
- **Cakupan tenant:** tenant terlihat bila didaftarkan di (`tenants.property_id`) atau punya kontrak di properti dalam cakupan pengguna. Di luar cakupan → 404. `GET /tenants/check-nik` sengaja lintas properti (FR-M4-04) dan hanya mengembalikan data minimal.
- **Alur status kontrak:** `PENDING_APPROVAL` → (disetujui) `HOLD` → (booking fee) `AWAITING_SIGNATURE` → (unggah TTD) `ACTIVE` → (check-in, S5) `RUNNING`. Booking fee 0: `HOLD` → `ACTIVE` langsung. Sebelum `ACTIVE` bisa `CANCELLED` (manual, ditolak, atau hold kedaluwarsa oleh job setiap 5 menit).
- Kamar menjadi **Reserved** sejak booking dibuat (termasuk saat menunggu approval) dan kembali **Available** bila booking batal.
- **Approval:** diskon > batas properti → `DISCOUNT`; tenant blacklist → `BLACKLIST_BOOKING`. Satu kontrak satu approval.
- **Anti-bentrok (BR-01):** exclusion constraint `contracts_no_overlap` pada `(room_id, daterange(start_date, end_date, '[)'))` untuk status aktif. `end_date` eksklusif: kontrak baru boleh mulai di hari kontrak lama berakhir. Dipakai `daterange` (bukan `tstzrange`) karena kolomnya bertipe tanggal.
- Ringkasan biaya selalu dari server (`POST /contracts/preview`, `summary` di detail kontrak) — frontend tidak menghitung sendiri.

## 8d. Tagihan & pembayaran
- **Aturan murni** ada di `backend/src/billing/billing-rules.ts` (siklus, denda, nomor, baris invoice) dan dipakai juga oleh seed, sehingga data contoh sama persis dengan hasil job.
- **Siklus:** masa sewa ke-k dimulai `addMonths(mulai, k)`. Invoice pertama (sewa − diskon + deposit − booking fee) terbit saat kontrak menjadi `ACTIVE` dengan jatuh tempo = tanggal mulai. Invoice bulanan jatuh tempo tanggal `dueDay` di bulan masa sewa dimulai dan terbit H-`invoiceLeadDays`. Periode `YYMM` unik per kontrak dan jenis invoice (`@@unique([contractId, period, kind])`), jadi job aman dijalankan ulang. Durasi kontrak selalu bulan penuh, jadi tidak ada prorata.
- **Job harian 00.05 WIB** (`InvoicesService.runDaily`): terbitkan invoice yang tanggal terbitnya tiba (maks. 7 hari setelah jatuh tempo, agar kontrak tanpa riwayat tidak ditagih mundur), lalu tandai `OVERDUE` dan hitung ulang denda invoice terbuka.
- **Denda (sementara, menunggu Q-01):** `max(0, hari terlambat − tenggang) × tarif/hari kontrak`, paling banyak `lateFeeCap`. Hari selama bukti transfer `PENDING` tidak dihitung. Penghapusan denda yang disetujui disimpan di `invoices.late_fee_waived` dan tampil sebagai baris `LATE_FEE_WAIVER`.
- **Status:** `UNPAID` → (lewat jatuh tempo) `OVERDUE`; bukti transfer → `PENDING` → disetujui `PAID` / ditolak `UNPAID` atau `OVERDUE` sesuai tanggal (T-16). Tunai → `PAID` langsung. Paling banyak satu bukti `PENDING` per invoice (indeks unik parsial `payments_one_pending`).
- **Penyesuaian:** pembatalan, hapus denda, dan diskon invoice dieksekusi langsung oleh pemilik izin `payment.cancel` (Super Admin); pemilik `payment.cancel.request` (staff) membuat approval `INVOICE_CANCELLATION` / `LATE_FEE_WAIVER` / `DISCOUNT` dengan `subjectType: 'Invoice'`. Satu jenis approval bisa punya beberapa handler; tiap handler memeriksa `subjectType`.
- **Credit note** (BR-14) hanya untuk invoice `PAID`, oleh `payment.cancel`. Diterapkan ke invoice terbuka berikutnya dari kontrak yang sama (atau saat invoice berikutnya terbit) sebagai baris `CREDIT_NOTE`; bila tidak ada lagi, menunggu penyelesaian deposit di check-out (S5).
- **Meter:** satu catatan per kamar per periode invoice (`meter_readings.period` = periode invoice yang menagihnya). Angka awal = angka akhir periode sebelumnya; meter mundur ditolak (juga CHECK di database). Hanya kamar `POSTPAID`; air memakai `waterFlatFee` per bulan. Catatan yang masuk setelah invoice terbit memperbarui baris listrik/air selama invoice belum dibayar.
- **Kuitansi:** nomor `KWT-…` mengikuti nomor invoice, dibuat saat `PAID`; PDF dari `GET /invoices/:id/receipt`.

## 8e. Check-in, check-out & perpanjangan
- **Aturan murni** ada di `backend/src/inspections/inspection-rules.ts` (template checklist, syarat check-in, perhitungan refund).
- **Jadwal** `GET /inspections/today?days=7`: check-in = kontrak `ACTIVE` (bukan perpanjangan) yang mulai ≤ hari ini + N; check-out = kontrak `RUNNING` yang berakhir ≤ hari ini + N dan belum punya perpanjangan bertanda tangan. Yang terlewat tetap tampil (`when: 'overdue'`).
- **Check-in** `POST /contracts/:id/checkin`: checklist = 3 item dasar (`Pintu & kunci`, `Dinding & lantai`, `Lampu & stop kontak`) + fasilitas kamar, harus lengkap tanpa nama asing/dobel. Minimal 3 foto (`inspection_photo`). Syarat dicek ulang di server dalam transaksi: kontrak `ACTIVE`, invoice pertama `PAID`, KTP + selfie + kontak darurat ada, kamar `RESERVED`/`AVAILABLE`. Hasil: kontrak `RUNNING`, kamar `OCCUPIED`, tenant `ACTIVE`. `idempotencyKey` membuat kiriman ulang dari perangkat tidak dobel.
- **Refund** (BR-10): `deposit + credit note belum terpakai − kerusakan − tunggakan`. Tunggakan = semua invoice reguler yang belum `PAID`/`CANCELLED`, dengan denda dihitung per hari ini. `checkout/preview` dan `checkout` memakai perhitungan yang sama. Check-out ditolak bila masih ada bukti transfer `PENDING`.
- **Penyelesaian deposit** (`deposit_settlements`, satu per kontrak):
  - refund ≥ 0: tunggakan dilunasi dengan pembayaran metode `DEPOSIT` (kuitansi terbit seperti biasa);
  - refund < 0: semua tunggakan + kerusakan − deposit dipindah ke satu invoice `kind: SHORTFALL` bernomor `…-KRG`, jatuh tempo 7 hari, tanpa denda; invoice lama dibatalkan;
  - refund > 0 dan (`refundApprovalCap` kosong atau refund > ambang): approval `DEPOSIT_REFUND` (`subjectType: 'DepositSettlement'`, `subjectId` = id kontrak). Setelah disetujui, pemilik `payment.verify` mencatat `POST /contracts/:id/refund-paid`. Refund ≤ 0 langsung selesai.
  - Hasil: kontrak `COMPLETED`, kamar `CLEANING`, tenant `CHECKED_OUT` (bila tidak punya kontrak lain). Perpanjangan yang belum ditandatangani ikut dibatalkan.
- **Berita acara** `GET /inspections/:id/pdf`: checklist, foto JPEG/PNG (maks. 12), dan ringkasan deposit untuk check-out.
- **Perpanjangan** (sementara sampai Q-07) `GET /contracts/:id/renewal` → `POST /contracts/:id/renew {months}`: kontrak baru `AWAITING_SIGNATURE` mulai di tanggal berakhir kontrak lama, harga kamar yang berlaku di tanggal itu, deposit dibawa (tidak ditagih lagi), booking fee 0, `dueDay` dan denda sama, `renewedFromId` menunjuk kontrak lama. Unggah kontrak bertanda tangan → `ACTIVE` + invoice pertama (sewa saja). Job 00.10 WIB (`rollRenewals`): kontrak lama yang berakhir → `COMPLETED`, perpanjangan → `RUNNING`, tanpa check-out/check-in.

## 8f. Dashboard, laporan & pencarian
- **Aturan murni** ada di `backend/src/reports/report-rules.ts` (bulan WIB, komponen pendapatan, aging, CSV).
- **Pendapatan** (`GET /reports/revenue?property=&from=YYYY-MM&to=YYYY-MM`, izin `report.revenue`): diakui di bulan `paidAt` invoice `PAID` (WIB). Baris invoice dipetakan ke komponen: sewa (termasuk diskon, credit note, dan potongan booking fee), listrik, air, denda, lainnya (termasuk invoice kekurangan). Deposit **tidak** dihitung. Booking fee diakui di bulan `bookingFeePaidAt`. Kerusakan yang dipotong dari deposit (tanpa invoice kekurangan) masuk "lainnya" di bulan check-out. Default 6 bulan terakhir, maksimum 24 bulan.
- **Okupansi** (`/reports/occupancy`): okupansi = `OCCUPIED / total`. Bulan lalu memakai snapshot terakhir di bulan itu (`occupancy_snapshots`, job 23.55 WIB, idempoten per tanggal+properti). Bulan berjalan memakai hitungan langsung. `source: live | snapshot | null` (null = belum ada data).
- **Tunggakan** (`/reports/aging`): invoice `UNPAID`/`OVERDUE`/`PENDING` dengan umur dari jatuh tempo: `current`, `d1_7`, `d8_30`, `d31_60`, `d60`.
- **Ekspor** `GET /reports/:type/export?format=csv|pdf` (type = `revenue|occupancy|aging`, filter sama): CSV UTF-8 dengan BOM, pemisah `;`, CRLF. PDF memakai kop Antasena. Setiap ekspor dicatat di audit ("Ekspor laporan").
- **Dashboard** `GET /dashboard?property=`: angka okupansi dan pendapatan memakai fungsi yang sama dengan laporan, sehingga selalu cocok. `approvals` dan `revenue` bernilai `null` bila pengguna tidak punya izinnya.
- **Agenda staff** `GET /dashboard/agenda?property=`: jadwal check-in/out hari ini (termasuk yang terlewat), bukti transfer `PENDING` (izin `payment.verify`), booking terbuka (izin `booking.create`), dan kamar `CLEANING`/`MAINTENANCE`.
- **Badge menu** `GET /dashboard/badges`: `approvals`, `bookings`, `payments`, `inspections`, dan `notifications` (in-app belum dibaca). Frontend memuat ulang tiap 60 detik dan setelah setiap mutasi.
- **Pencarian** `GET /search?q=` (min. 2 karakter): kamar (awalan nomor), tenant (nama, HP, 4 digit akhir atau NIK lengkap), kontrak, dan invoice/kuitansi, maks. 5 per kelompok, dalam cakupan properti pengguna. Tiap hasil membawa `href` halaman tujuan.
- **Persetujuan:** `GET /approvals?status=DONE&from=&to=` untuk riwayat (filter `decidedAt`). Tiap item membawa `attachments` (dibuka lewat `/files/:id/url`).
- **Migrasi data:** `npm run data:import -- --dir <folder> [--commit]`, lihat `docs/migrasi/README.md`.

## 8g. Portal penghuni & notifikasi
- **Dua jenis token.** Pengelola: JWT `typ: 'user'`. Penghuni: JWT `typ: 'tenant'` (`sub` = id tenant) dari `POST /auth/otp/verify`, cookie dan refresh sama. Endpoint default hanya untuk pengelola (token penghuni → 403). `@ForAudience('tenant')` untuk `/portal/*`, `@ForAudience('any')` untuk `/notifications`, `/push`, `/auth/me`. Di service, penghuni diwakili `TenantPrincipal`; audit mencatat `actorLabel` "Nama (Penghuni)" tanpa `userId`.
- **Akses portal** berlaku selama tenant punya kontrak `ACTIVE`/`RUNNING` dan tidak di-blacklist, dicek ulang di setiap request (setelah check-out atau blacklist langsung 401 `ACCOUNT_INACTIVE`).
- **OTP** (`backend/src/auth/otp-rules.ts`): 6 digit, berlaku 5 menit, maks. 3 kali kirim per nomor per jam (juga untuk nomor tidak terdaftar, agar tidak bisa dipakai menebak nomor) dan 20 per IP per jam, maks. 5 kali salah per kode. Respons `otp/request` selalu sama untuk nomor terdaftar maupun tidak. Kode hanya disimpan sebagai HMAC. Di luar production dengan `WA_PROVIDER=log`, respons membawa `devCode`.
- **Portal:** `GET /portal/me`, `/portal/contract`, `/portal/contract/pdf`, `POST /portal/contract/renewal {months, note?}`, `GET /portal/invoices` (tanpa invoice `CANCELLED`), `/portal/invoices/:id/receipt`, `POST /portal/files/presign` → unggah → `POST /portal/files/:id/confirm` → `POST /portal/invoices/:id/proof {proofFileId}`. Id milik penghuni lain dijawab 404.
- **Notifikasi** (`backend/src/notifications`): tabel `notifications` sekaligus outbox. `IN_APP` langsung terkirim; `WHATSAPP` dan `PUSH` dibuat di transaksi pemicunya dengan `nextAttemptAt = now`, lalu dikirim job `notification-dispatch` tiap menit. Gagal → dicoba lagi setelah 1, 5, 15, 60 menit, lalu berhenti (`error` tersimpan). `dedupeKey` mencegah notifikasi terjadwal ganda. OTP dikirim langsung, tidak lewat outbox, dan kodenya tidak disimpan.
- **Pemicu:** invoice terbit, H-1 jatuh tempo (job 00.05), menjadi Overdue, bukti disetujui/ditolak (termasuk tunai) → penghuni (in-app + WA + push). Bukti transfer masuk → pemilik `payment.verify` di properti itu. Approval baru → pemilik `approve` (Owner; Super Admin bila `APPROVAL_ALLOW_SUPERADMIN`). Keputusan approval → pengaju. Pengajuan perpanjangan → pemilik `booking.create`. Pelaku sendiri tidak diberi notifikasi.
- **Unggah dari portal:** `POST /portal/files/presign` menerima `purpose` `payment_proof` (default) atau `ticket_attachment` (foto/video laporan kerusakan). File `PRIVATE` hanya bisa dibuka lewat `/files/:id/url` oleh pengunggah, pengguna global, atau staff yang memegang properti pemilik file; di luar itu 404.
- **Push:** `GET /push/key`, `POST /push/subscribe` (bentuk `PushSubscription.toJSON()`), `POST /push/unsubscribe`. Satu endpoint = satu perangkat; endpoint yang dijawab 404/410 dihapus. Frontend melepas langganan perangkat saat logout.

## 8h. Keluhan, offline & riwayat tenant
- **Aturan murni** ada di `backend/src/tickets/ticket-rules.ts` (SLA, transisi status, label).
- **Portal:** `GET/POST /portal/tickets` (lampiran maks. 5 file `ticket_attachment`), `GET /portal/tickets/:id`, `POST /portal/tickets/:id/rating {rating 1–5, comment?}` (`RESOLVED` → `CLOSED`), `POST /portal/tickets/:id/reopen {reason}` (`RESOLVED` → `IN_PROGRESS`, SLA dihitung ulang), `GET /portal/tickets/:id/attachments/:fileId/url`. Hanya penghuni dengan kontrak `RUNNING`.
- **Staff:** `GET /tickets?status=ACTIVE|ALL|<status>&mine=&property=&q=`, `GET /tickets/summary`, `GET /tickets/:id`, `PATCH /tickets/:id {assigneeId?, status?, priority?, note?}`, `POST /tickets/:id/updates {note}`, `POST /tickets/:id/maintenance {note?}` (butuh juga `room.status`; kamar → `MAINTENANCE` dengan alasan nomor tiket), `GET /tickets/:id/attachments/:fileId/url`. Penugasan pertama saat `NEW` memindahkan status ke `IN_PROGRESS`.
- **Transisi:** `NEW` → `IN_PROGRESS`/`WAITING_PARTS`/`RESOLVED`; `IN_PROGRESS` ↔ `WAITING_PARTS`; keduanya → `RESOLVED`; `RESOLVED` → `IN_PROGRESS`. `CLOSED` final.
- **SLA:** `slaDueAt` = dibuat + Emergency 4 / High 24 / Medium 48 / Low 72 jam; mengubah prioritas menghitung ulang. Job tiap 10 menit mengeskalasi sekali per tiket (`slaEscalatedAt`). Job tiap jam menutup tiket `RESOLVED` setelah `TICKET_AUTO_CLOSE_DAYS` hari (default 3, Q-15).
- **Check-in/out offline:** frontend menyimpan kiriman di IndexedDB dan mengirim ulang saat online (Background Sync bila tersedia). `idempotencyKey` yang sama untuk kontrak dan jenis yang sama mengembalikan hasil pertama, termasuk saat dua kiriman bersamaan.
- **Riwayat tenant** `GET /tenants/:id/history`: kontrak, tanda tangan, pembatalan, check-in/out, deposit, pembayaran (termasuk yang ditolak), dan keluhan, terbaru dulu, dengan ringkasan. Pengguna non-global hanya melihat peristiwa di properti cakupannya.

## 9. Alur kerja kontrak API
1. Backend menambah atau mengubah endpoint beserta dekorator Swagger (`@ApiProperty`, `@ApiOkResponse`).
2. `cd backend && npm run openapi:export` → commit `backend/openapi.json`.
3. Di root: `npm run api:types` → commit `lib/api/schema.d.ts`.
4. CI gagal bila salah satu file tersebut tidak sinkron dengan kode.
