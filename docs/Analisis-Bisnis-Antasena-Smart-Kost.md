# Dokumen Analisis Bisnis & Spesifikasi Kebutuhan
## Antasena Tropical — Sistem Smart Kost

| Item | Keterangan |
|---|---|
| Versi dokumen | 1.0 (Draft untuk review) |
| Tanggal | 11 Desember 2026 |
| Disusun oleh | Business Analyst |
| Sumber analisis | Mockup PWA di repository `antasenakost` (commit `e53a105`), Next.js 14 + TypeScript |
| Pembaca | Product Owner, Owner bisnis, tim Backend (NestJS + PostgreSQL), tim Frontend, QA |
| Status | Menunggu konfirmasi atas bagian 14 (Temuan) dan 15 (Pertanyaan terbuka) |

---

## Daftar Isi
1. [Ringkasan Eksekutif](#1-ringkasan-eksekutif)
2. [Ruang Lingkup](#2-ruang-lingkup)
3. [Pemangku Kepentingan & Peran Pengguna](#3-pemangku-kepentingan--peran-pengguna)
4. [Peta Modul & Halaman](#4-peta-modul--halaman)
5. [Kebutuhan Fungsional per Modul](#5-kebutuhan-fungsional-per-modul)
6. [Aturan Bisnis & Parameter](#6-aturan-bisnis--parameter)
7. [Siklus Status (State Machine)](#7-siklus-status-state-machine)
8. [Alur Proses Bisnis Utama](#8-alur-proses-bisnis-utama)
9. [Model Data Konseptual](#9-model-data-konseptual)
10. [Matriks Hak Akses](#10-matriks-hak-akses)
11. [Kebutuhan Non-Fungsional](#11-kebutuhan-non-fungsional)
12. [Integrasi & Notifikasi](#12-integrasi--notifikasi)
13. [Usulan Endpoint API](#13-usulan-endpoint-api)
14. [Temuan: Gap & Inkonsistensi Mockup](#14-temuan-gap--inkonsistensi-mockup)
15. [Pertanyaan Terbuka untuk Stakeholder](#15-pertanyaan-terbuka-untuk-stakeholder)
16. [Rencana Tahapan Pengembangan](#16-rencana-tahapan-pengembangan)
17. [Lampiran](#17-lampiran)

---

## 1. Ringkasan Eksekutif

Antasena Tropical mengelola kost di beberapa lokasi (saat ini **Kost Living Bogor** dengan 30 kamar dan **Kost Living Ciledug** dengan 18 kamar). Sistem Smart Kost dibuat untuk menggantikan pencatatan manual dengan satu aplikasi yang dipakai oleh pengelola dan penghuni.

Mockup sudah menggambarkan **9 modul utama** ditambah 4 modul pendukung:

- **Modul utama:** Login & Akses, Properti, Kamar, Tenant, Booking & Kontrak, Check-in/Check-out, Tagihan & Pembayaran, Dashboard, Laporan.
- **Modul pendukung:** Persetujuan (approval Owner), Audit Log, Keluhan Penghuni (tiket kerusakan), Portal Penghuni.

**Nilai bisnis yang dituju:**
1. Okupansi dan pendapatan per properti terlihat langsung oleh Owner.
2. Tidak ada booking ganda untuk satu kamar, dan kamar ditahan otomatis selama masa hold.
3. Invoice terbit otomatis, denda dihitung sistem, dan bukti transfer diverifikasi di aplikasi.
4. Pengeluaran yang sensitif (diskon, hapus denda, refund, pembatalan, perubahan harga, blacklist) dikendalikan lewat persetujuan Owner.
5. Setiap perubahan data penting tercatat di audit log.
6. Penghuni bisa membayar, mengunduh kuitansi dan kontrak, serta melaporkan kerusakan sendiri.

**Status mockup:** semua data masih data contoh di browser (`lib/data.ts`, `localStorage` untuk tiket). Login belum memakai autentikasi, dan perhitungan bisnis (denda, refund, cek bentrok) masih di sisi klien. Tahap berikutnya adalah membangun backend dan memindahkan logika bisnis ke server.

---

## 2. Ruang Lingkup

### 2.1 Termasuk (In Scope) — berdasarkan mockup

| Kode | Modul | Halaman mockup |
|---|---|---|
| M1 | Login, Pengguna & Hak Akses | `/login`, `/pengaturan`, `/logout` |
| M2 | Properti | `/properti`, `/properti/baru` |
| M3 | Kamar | `/kamar`, `/kamar/baru` |
| M4 | Tenant | `/tenant` |
| M5 | Booking & Kontrak | `/booking` |
| M6 | Check-in / Check-out | `/checkin` |
| M7 | Tagihan & Pembayaran | `/tagihan` |
| M8 | Dashboard | `/dashboard` |
| M9 | Laporan | `/laporan` |
| M10 | Persetujuan (Approval) | `/persetujuan` |
| M11 | Audit Log | `/audit` |
| M12 | Keluhan Penghuni (Tiket) | `/keluhan`, `/portal/laporan` |
| M13 | Portal Penghuni | `/portal`, `/portal/tagihan`, `/portal/kontrak` |
| — | PWA & Offline | `/offline`, `manifest.webmanifest`, `sw.js` |

### 2.2 Tidak termasuk (Out of Scope) fase ini — perlu dikonfirmasi
- Payment gateway otomatis (Virtual Account, QRIS, e-wallet). Mockup hanya mendukung transfer manual dan tunai.
- Tanda tangan elektronik tersertifikasi. Mockup memakai cetak, tanda tangan basah, lalu unggah.
- Akuntansi lengkap (jurnal, buku besar, pengeluaran operasional).
- Pemasaran atau listing kamar untuk publik dan booking online oleh calon penghuni.
- Integrasi smart lock dan meter listrik IoT.

---

## 3. Pemangku Kepentingan & Peran Pengguna

### 3.1 Peran sistem

| Peran | Deskripsi | Cakupan properti | Beranda | Perangkat utama |
|---|---|---|---|---|
| **Super Admin** | Mengatur properti, pengguna, hak akses, dan seluruh data operasional | Semua properti | `/dashboard` | Laptop |
| **Owner** | Memantau kinerja bisnis, menyetujui atau menolak permintaan sensitif, melihat laporan pendapatan | Semua properti | `/dashboard` | HP & laptop |
| **Staff** | Menjalankan operasional harian: kamar, tenant, booking, check-in/out, verifikasi bayar, keluhan | Hanya properti yang ditugaskan; izin bisa **berbeda per properti** | `/dashboard` (tugas hari ini) | HP |
| **Tenant (Penghuni)** | Melihat tagihan, mengunggah bukti bayar, melihat kontrak, melaporkan kerusakan | Kamar sendiri | `/portal` | HP |

### 3.2 Akun demo di mockup

| Akun | Peran | Penugasan |
|---|---|---|
| Admin Antasena | Super Admin | Semua |
| Rina Susanti | Owner | Semua |
| Budi | Staff | Bogor, izin penuh |
| Lia | Staff | Ciledug, izin penuh |
| Andi | Staff teknisi | Bogor (status kamar, check-in/out, keluhan); Ciledug (status kamar, keluhan) |
| John | Tenant | Kamar 101 Bogor |

### 3.3 Metode login
- **Pengelola** (Super Admin, Owner, Staff): email dan password, sesi berbasis JWT.
- **Tenant:** nomor WhatsApp dan **OTP WhatsApp**.
- Masa sesi di mockup: 8 jam.

---

## 4. Peta Modul & Halaman

### 4.1 Navigasi per peran

| Halaman | Super Admin | Owner | Staff | Tenant |
|---|:-:|:-:|:-:|:-:|
| Dashboard | ✓ | ✓ | ✓ (Tugas hari ini) | – |
| Properti | ✓ kelola | ✓ lihat | – | – |
| Tambah properti | ✓ | – | – | – |
| Kamar | ✓ | ✓ lihat + ubah harga | ✓ | – |
| Tambah kamar | ✓ | – | ✓ (bila punya izin `room.create`) | – |
| Tenant | ✓ | ✓ lihat + blacklist | ✓ | – |
| Booking & Kontrak | ✓ | ✓ (lihat, sebagai "Kontrak") | ✓ | – |
| Check-in / Check-out | ✓ | – | ✓ | – |
| Tagihan & Pembayaran | ✓ | ✓ lihat | ✓ | – |
| Keluhan penghuni | ✓ | ✓ lihat | ✓ | – |
| Persetujuan | ✓ | ✓ | – | – |
| Laporan | ✓ (semua) | ✓ (semua) | ✓ (operasional: okupansi & tunggakan) | – |
| Audit Log | ✓ | ✓ | – | – |
| Pengguna & Akses | ✓ | – | – | – |
| Portal (Beranda, Tagihan, Lapor kerusakan, Kontrak) | – | – | – | ✓ |

Navigasi di HP memakai bilah bawah berisi 4–5 ikon per peran. Menu lainnya ada di `/menu`.
Akses ke halaman yang tidak diizinkan dialihkan ke beranda peran dengan pesan "Halaman … tidak tersedia untuk peran …".

### 4.2 Filter properti
Pengguna dengan akses ke lebih dari satu properti bisa memfilter tampilan per properti ("Semua properti", "Bogor", "Ciledug"). Filter tersedia di Dashboard, Booking, Kamar, dan Keluhan. Staff dengan satu properti hanya melihat label properti tanpa filter.

---

## 5. Kebutuhan Fungsional per Modul

Format ID: `FR-<Modul>-<nomor>`. Prioritas: **M** = Must, **S** = Should, **C** = Could.

### M1 — Login, Pengguna & Hak Akses

| ID | Kebutuhan | Prioritas |
|---|---|:-:|
| FR-M1-01 | Pengelola login dengan email dan password. Sistem menerbitkan JWT berisi user id, peran, dan penugasan properti. | M |
| FR-M1-02 | Tenant login dengan nomor WhatsApp dan OTP sekali pakai. | M |
| FR-M1-03 | Setelah login, pengguna diarahkan ke beranda sesuai peran. | M |
| FR-M1-04 | Logout menghapus sesi. Sesi berakhir otomatis setelah 8 jam tidak aktif (perlu konfirmasi). | M |
| FR-M1-05 | Super Admin dapat menambah, mengubah, dan menonaktifkan pengguna pengelola. | M |
| FR-M1-06 | Super Admin menugaskan staff ke satu atau beberapa properti. Izin dipilih **per properti** dari 9 izin staff (lihat 10.2). | M |
| FR-M1-07 | Super Admin mengatur **batas maksimal izin peran Staff** dalam matriks Modul × Aksi (Lihat, Buat, Ubah, Hapus, Approve). Izin per properti tidak boleh melebihi batas ini. | S |
| FR-M1-08 | Perubahan penugasan berlaku pada login berikutnya, atau langsung bila token di-refresh. | M |
| FR-M1-09 | Semua perubahan pengguna dan hak akses tercatat di audit log. | M |
| FR-M1-10 | Otorisasi ditegakkan di **API** (bukan hanya disembunyikan di UI): setiap request dicek peran, izin, dan properti datanya. | M |

### M2 — Properti

| ID | Kebutuhan | Prioritas |
|---|---|:-:|
| FR-M2-01 | Menampilkan daftar properti dalam cakupan pengguna, dengan alamat, PIC, jumlah lantai/kamar, fasilitas, jam check-in/out, dan okupansi (terisi/total). | M |
| FR-M2-02 | Super Admin menambah properti dalam 5 bagian: (1) informasi dasar, (2) struktur bangunan & kamar awal, (3) fasilitas umum, (4) aturan sewa & tagihan, (5) rekening & foto. | M |
| FR-M2-03 | **Kode properti** terdiri dari 3 huruf kapital, unik, dan dipakai di nomor invoice (`INV-DPK-2701-101`). Kode tidak dapat diubah setelah dipakai. | M |
| FR-M2-04 | Opsi **buat kamar otomatis**: jumlah lantai (1–20) × kamar per lantai (1–50), format nomor "Lantai + urut" (101, 102…) atau "Urut" (001, 002…), dengan tipe dan harga default. | M |
| FR-M2-05 | Pengaturan per properti: jam check-in/out, masa hold booking (jam), tanggal jatuh tempo (1–28), invoice terbit H-n (1–14), denda per hari, deposit standar, batas diskon tanpa approval, rekening bank (bank, nomor, atas nama). | M |
| FR-M2-06 | Ringkasan langsung saat input: total kamar dan potensi pendapatan sewa penuh per bulan. | C |
| FR-M2-07 | Super Admin mengubah data dan pengaturan properti. Perubahan pengaturan finansial tercatat di audit log. | M |
| FR-M2-08 | Unggah foto properti (beberapa file). | S |
| FR-M2-09 | Setelah properti tersimpan, tampilkan tautan cepat ke "Tambah kamar" dan "Tugaskan staff". | C |

Validasi: nama, kode, kota, alamat (min. 10 karakter), PIC, dan nomor rekening wajib diisi.

### M3 — Kamar

| ID | Kebutuhan | Prioritas |
|---|---|:-:|
| FR-M3-01 | **Denah kamar per lantai** berwarna sesuai status, dengan legenda dan jumlah kamar per status. | M |
| FR-M3-02 | Panel detail kamar: tipe, luas, lantai, harga bulanan & harian, fasilitas, penghuni. | M |
| FR-M3-03 | Ubah status manual oleh pengguna dengan izin `room.status` di properti tersebut. **Alasan wajib diisi**, dan perubahan tercatat di audit log. | M |
| FR-M3-04 | Status juga berubah **otomatis** dari proses lain: booking aktif → Reserved, check-in → Occupied, check-out → Cleaning. | M |
| FR-M3-05 | Ubah harga kamar: **Owner** langsung menyimpan; **Super Admin** mengajukan ke Owner. Harga baru hanya berlaku untuk **kontrak baru**. | M |
| FR-M3-06 | Tambah kamar mode **satu kamar** atau **banyak sekaligus** (maks. 30 kamar dalam satu lantai, mulai dari urutan tertentu). | M |
| FR-M3-07 | Validasi nomor kamar: 3–4 digit dan boleh diakhiri huruf (`118`, `118A`); unik dalam properti; lantai ≤ jumlah lantai properti; harga bulanan ≥ Rp 100.000. | M |
| FR-M3-08 | Tipe kamar dengan default luas dan harga (Standard 12 m² Rp 1,5 jt; Deluxe 16 m² Rp 1,9 jt; Suite 20 m² Rp 2,4 jt). Bila harga diubah dari default dan pengguna tidak punya izin `room.price`, kamar tetap dibuat dengan harga tipe dan harga khusus diajukan ke Owner. | M |
| FR-M3-09 | Fasilitas kamar (AC, kamar mandi dalam, water heater, dll.), jenis meter listrik (Token prabayar / Pascabayar / Termasuk sewa) beserta nomor meter, status awal (Available / Maintenance / Cleaning), dan foto. | M |
| FR-M3-10 | Tampilkan jumlah kamar saat ini dibanding kapasitas properti. | C |

### M4 — Tenant

| ID | Kebutuhan | Prioritas |
|---|---|:-:|
| FR-M4-01 | Daftar tenant dengan pencarian (nama, NIK, no. HP) dan filter status (Active, Reserved, Checked_out, Blacklisted). | M |
| FR-M4-02 | Detail tenant: NIK (ditampilkan tersamar), no. HP, kontak darurat, status, ringkasan tagihan, riwayat. | M |
| FR-M4-03 | Pendaftaran tenant: nama sesuai KTP, NIK 16 digit, no. HP, kontak darurat, **foto KTP** (kamera belakang) dan **foto diri** (kamera depan). | M |
| FR-M4-04 | **Cek NIK** saat input, lintas semua properti: bila NIK sudah terdaftar, tawarkan memakai data yang ada; bila NIK **blacklist**, tampilkan peringatan dan booking hanya bisa dilanjutkan dengan persetujuan Owner. | M |
| FR-M4-05 | Blacklist: **Owner/Super Admin** memasukkan langsung; **Staff** mengajukan ke Owner dengan alasan dan bukti. | M |
| FR-M4-06 | Edit data tenant oleh pengguna dengan izin `tenant.create` di properti tenant. | M |
| FR-M4-07 | Riwayat tenant: kontrak, kamar, pembayaran, keluhan, check-in/out. | S |

### M5 — Booking & Kontrak

| ID | Kebutuhan | Prioritas |
|---|---|:-:|
| FR-M5-01 | Wizard booking 4 langkah: **(1) Pilih kamar → (2) Data tenant → (3) Detail kontrak → (4) Tanda tangan**. | M |
| FR-M5-02 | Langkah 1 hanya menampilkan kamar **Available** di properti tempat pengguna punya izin `booking.create`. | M |
| FR-M5-03 | **Cek bentrok** di server: satu kamar tidak boleh punya dua booking/kontrak yang periodenya tumpang tindih. | M |
| FR-M5-04 | Langkah 2: pilih tenant yang sudah ada atau daftarkan baru. NIK diverifikasi terhadap blacklist. | M |
| FR-M5-05 | Langkah 3: tanggal mulai, durasi (1, 3, 6, 12 bulan), sewa bulanan (dari harga kamar, tidak bisa diubah), deposit, booking fee, diskon bulan pertama, tanggal jatuh tempo, denda per hari. | M |
| FR-M5-06 | Ringkasan kontrak dihitung otomatis: periode dan tanggal berakhir, sewa bulan pertama setelah diskon, deposit, booking fee (dipotong), **total dibayar sebelum check-in**, dan nilai kontrak. | M |
| FR-M5-07 | Diskon di atas batas properti (default Rp 100.000) membuat **permintaan approval** ke Owner. Kontrak menunggu keputusan sebelum aktif. | M |
| FR-M5-08 | Setelah booking dibuat, kamar **di-hold** selama masa hold (default 24 jam). Bila booking fee tidak dibayar dalam masa hold, booking batal otomatis dan kamar kembali Available. | M |
| FR-M5-09 | Langkah 4: sistem membuat **PDF kontrak** dari template resmi. Staff mencetak, tenant menandatangani, lalu staff mengunggah hasil pindaian (PDF/gambar). | M |
| FR-M5-10 | Setelah kontrak bertanda tangan diunggah: kontrak menjadi **Active**, kamar menjadi **Reserved** sampai check-in, dan invoice pertama dijadwalkan. | M |
| FR-M5-11 | Daftar **kontrak habis ≤ 30 hari** dengan tombol **Perpanjang**. | M |
| FR-M5-12 | Owner (tanpa izin booking) melihat halaman ini sebagai daftar **Kontrak** (mode lihat). | M |
| FR-M5-13 | Tenant dapat **mengajukan perpanjangan** dari portal. Pengajuan masuk ke staff properti. | S |

### M6 — Check-in / Check-out

| ID | Kebutuhan | Prioritas |
|---|---|:-:|
| FR-M6-01 | Daftar jadwal check-in dan check-out hari ini per properti. | M |
| FR-M6-02 | **Check-in:** checklist kondisi per item kamar (Kasur, AC, Meja, Lemari, Kamar mandi, Router WiFi) dengan nilai Baik / Rusak ringan / Rusak berat. | M |
| FR-M6-03 | **Minimal 3 foto** kondisi awal, langsung dari kamera HP. | M |
| FR-M6-04 | Syarat check-in dicek sistem: kontrak Active (sudah ditandatangani), deposit lunas, data tenant dan KTP lengkap. Tombol "Selesaikan" nonaktif bila syarat belum terpenuhi. | M |
| FR-M6-05 | Setelah check-in: kamar → **Occupied**, tenant → **Active**, **berita acara PDF** tersimpan. | M |
| FR-M6-06 | **Mode offline:** checklist dan foto disimpan di perangkat dan dikirim otomatis saat online. | S |
| FR-M6-07 | **Check-out:** inspeksi per item dibandingkan dengan kondisi saat check-in, dan biaya kerusakan diisi per item. | M |
| FR-M6-08 | **Kalkulator refund deposit:** Refund = Deposit − total biaya kerusakan − tunggakan invoice. Tunggakan diambil otomatis dari invoice yang belum lunas. | M |
| FR-M6-09 | Bila hasilnya negatif, sistem menerbitkan **invoice kekurangan** untuk tenant. | M |
| FR-M6-10 | Refund di atas ambang (mockup: Rp 2.000.000) memerlukan persetujuan Owner. *Lihat temuan T-04.* | M |
| FR-M6-11 | Setelah check-out: tenant → **Checked_out**, kamar → **Cleaning**, refund dicatat. | M |

### M7 — Tagihan & Pembayaran

| ID | Kebutuhan | Prioritas |
|---|---|:-:|
| FR-M7-01 | **Invoice terbit otomatis** H-n sebelum jatuh tempo (default H-7) untuk setiap kontrak aktif. | M |
| FR-M7-02 | Format nomor invoice: `INV-{KODE_PROPERTI}-{YYMM}-{NO_KAMAR}`, contoh `INV-BGR-2612-101`. | M |
| FR-M7-03 | Komponen invoice: sewa, listrik, air, denda keterlambatan, diskon. **Total = sewa + listrik + air + denda − diskon.** | M |
| FR-M7-04 | Daftar invoice dengan tab status beserta jumlahnya: Semua, Unpaid, Pending, Overdue, Paid, Cancelled. | M |
| FR-M7-05 | **Verifikasi bukti transfer** (status Pending): lihat foto bukti, lalu **Setujui → Paid** (kuitansi PDF dibuat otomatis) atau **Tolak** dengan alasan wajib (status kembali Unpaid). | M |
| FR-M7-06 | **Catat pembayaran tunai** untuk invoice Unpaid/Overdue. Status → Paid, metode = Tunai, kuitansi dibuat. | M |
| FR-M7-07 | Staff dapat mengunggah bukti transfer atas nama tenant. | S |
| FR-M7-08 | **Pembatalan invoice:** Super Admin langsung; Staff mengajukan ke Owner. | M |
| FR-M7-09 | Invoice **Paid tidak bisa diubah**. Koreksi dilakukan dengan **credit note**. | M |
| FR-M7-10 | **Denda** dihitung otomatis per hari keterlambatan sesuai tarif properti (default Rp 50.000/hari). *Lihat temuan T-02.* | M |
| FR-M7-11 | Penghapusan denda dan diskon pada invoice diajukan ke Owner. | M |
| FR-M7-12 | Cetak kuitansi untuk invoice Paid. | M |
| FR-M7-13 | Owner melihat tagihan dalam mode lihat dengan tautan ke halaman Persetujuan. | M |
| FR-M7-14 | Tampilkan jadwal terbit invoice periode berikutnya. | C |

### M8 — Dashboard

| ID | Kebutuhan | Prioritas |
|---|---|:-:|
| FR-M8-01 | **Owner/Super Admin:** sapaan, okupansi, jumlah permintaan approval, jumlah invoice overdue, **cincin pencapaian target pendapatan bulan ini**. | M |
| FR-M8-02 | KPI: Okupansi (% dan terisi/total), Menunggu persetujuan, Tunggakan (Rp dan jumlah invoice), Kamar per status. | M |
| FR-M8-03 | Grafik batang **pendapatan 6 bulan terakhir** (Rp juta). | M |
| FR-M8-04 | Panel "Menunggu persetujuan" dan "Okupansi per properti". | M |
| FR-M8-05 | Tabel tunggakan (invoice Overdue) dan ringkasan keluhan aktif. | M |
| FR-M8-06 | **Staff:** "Tugas hari ini" berisi agenda (check-in, check-out, verifikasi, serah terima kunci), bukti bayar yang menunggu verifikasi, dan kamar yang perlu perhatian (status selain Occupied). | M |
| FR-M8-07 | Semua angka mengikuti filter properti dan cakupan pengguna. | M |
| FR-M8-08 | Pengaturan **target pendapatan bulanan per properti** (mockup: Bogor Rp 42 jt, Ciledug Rp 26 jt). *Belum ada UI, lihat temuan T-10.* | S |

### M9 — Laporan

| ID | Kebutuhan | Prioritas |
|---|---|:-:|
| FR-M9-01 | **Laporan Pendapatan** per komponen (sewa, listrik, air, denda, lain-lain, total) per bulan. Hanya untuk Owner dan Super Admin (`report.revenue`). | M |
| FR-M9-02 | **Laporan Okupansi** per properti (jumlah kamar, terisi, %). | M |
| FR-M9-03 | **Laporan Tunggakan**: invoice Unpaid/Overdue (no. invoice, tenant, kamar, jatuh tempo, total, status). | M |
| FR-M9-04 | **Ekspor Excel (CSV)** dengan pemisah titik koma dan BOM UTF-8 agar terbaca benar di Excel berbahasa Indonesia. | M |
| FR-M9-05 | **Cetak / simpan PDF**. | M |
| FR-M9-06 | Pilihan periode (bulan/rentang tanggal) dan filter properti. *Belum ada di mockup.* | S |
| FR-M9-07 | Aging tunggakan per kelompok umur (1–7, 8–30, 31–60, > 60 hari). | S |

### M10 — Persetujuan (Approval)

| ID | Kebutuhan | Prioritas |
|---|---|:-:|
| FR-M10-01 | Jenis permintaan: **Diskon, Hapus denda, Refund deposit, Blacklist, Perubahan harga, Pembatalan invoice**. | M |
| FR-M10-02 | Setiap permintaan memuat ID, jenis, subjek, detail/alasan, nilai (bila ada), pengaju, properti, waktu, dan lampiran bukti. | M |
| FR-M10-03 | Owner/Super Admin memilih **Setujui** atau **Tolak** dengan catatan opsional. | M |
| FR-M10-04 | Keputusan langsung **dieksekusi** ke data terkait (contoh: hapus denda mengurangi invoice; blacklist mengubah status tenant; perubahan harga dijadwalkan pada tanggal berlaku). | M |
| FR-M10-05 | Pengaju menerima notifikasi keputusan. | M |
| FR-M10-06 | Setiap keputusan tercatat di audit log. | M |
| FR-M10-07 | Pengguna tidak boleh menyetujui permintaannya sendiri. *Lihat temuan T-05.* | M |

### M11 — Audit Log

| ID | Kebutuhan | Prioritas |
|---|---|:-:|
| FR-M11-01 | Mencatat waktu, pengguna (dan peran), aksi, data (sebelum → sesudah), dan properti. | M |
| FR-M11-02 | Aksi yang wajib dicatat: verifikasi/pencatatan pembayaran, pembatalan, credit note, perubahan status kamar, perubahan harga, blacklist, pengajuan dan keputusan approval, perubahan hak akses/penugasan, perubahan pengaturan properti. | M |
| FR-M11-03 | Log **tidak bisa diubah atau dihapus** (append-only). | M |
| FR-M11-04 | Pencarian berdasarkan pengguna, aksi, atau data, dan cetak. | M |
| FR-M11-05 | Filter rentang tanggal dan properti. | S |

### M12 — Keluhan Penghuni (Tiket Kerusakan)

| ID | Kebutuhan | Prioritas |
|---|---|:-:|
| FR-M12-01 | Tenant membuat laporan: **kategori** (Air, AC, Listrik, Internet, Perabot, Kebersihan, Keamanan, Lainnya), judul (bisa memilih dari contoh), detail (min. 10 karakter), **urgensi**, waktu kunjungan yang nyaman, foto/video, izin teknisi masuk kamar saat penghuni tidak ada. | M |
| FR-M12-02 | **SLA respons** per urgensi: Darurat 4 jam, Tinggi 24 jam, Sedang 48 jam, Rendah 72 jam. | M |
| FR-M12-03 | Laporan baru langsung memberi notifikasi ke staff properti yang punya izin `ticket.handle`. | M |
| FR-M12-04 | Staff melihat daftar laporan dengan KPI (Baru, Sedang dikerjakan, Darurat aktif, Kepuasan rata-rata), tab status, dan urutan berdasarkan urgensi. | M |
| FR-M12-05 | Staff menugaskan petugas (hanya staff dengan `ticket.handle` di properti itu). Penugasan pertama mengubah status Baru → Diproses. | M |
| FR-M12-06 | Staff mengirim catatan yang terlihat oleh tenant, dan mengubah status (Diproses, Menunggu suku cadang, Selesai). | M |
| FR-M12-07 | Setiap perubahan tampil di **riwayat (timeline)** tiket. | M |
| FR-M12-08 | Tenant memberi **nilai 1–5 bintang** saat tiket Selesai (tiket menjadi **Ditutup**), atau memilih **"Masih bermasalah"** untuk membuka kembali (status → Diproses). | M |
| FR-M12-09 | Owner melihat keluhan dalam mode lihat untuk memantau kecepatan penanganan. | M |
| FR-M12-10 | Opsi menandai kamar **Maintenance** dari tiket. | S |
| FR-M12-11 | Penanda SLA terlewati dan eskalasi ke Owner/PIC. | S |

### M13 — Portal Penghuni

| ID | Kebutuhan | Prioritas |
|---|---|:-:|
| FR-M13-01 | Beranda: kamar dan properti, status tagihan bulan ini, estimasi tagihan berikutnya, tagihan terakhir, ringkasan kontrak (kamar, tanggal berakhir, deposit), dan pemberitahuan. | M |
| FR-M13-02 | **Tagihan saya**: daftar invoice, rincian komponen, instruksi transfer (bank dan rekening properti), **unggah bukti transfer** (JPG/PNG/PDF) → status Pending. Pesan bahwa verifikasi paling lama 1×24 jam. | M |
| FR-M13-03 | Unduh **kuitansi** untuk invoice Paid. | M |
| FR-M13-04 | **Kontrak & aturan**: detail kontrak, tata tertib, fasilitas, unduh PDF kontrak, ajukan perpanjangan. | M |
| FR-M13-05 | **Lapor kerusakan** dan pantau status (lihat M12). | M |
| FR-M13-06 | Tautan chat WhatsApp ke pengelola properti. | S |
| FR-M13-07 | Tenant hanya bisa melihat data miliknya sendiri. | M |

### PWA & Offline

| ID | Kebutuhan | Prioritas |
|---|---|:-:|
| FR-PWA-01 | Aplikasi bisa dipasang di Android, iOS, dan laptop (manifest dan ikon 192/512). Tampilkan banner "Pasang aplikasi". | M |
| FR-PWA-02 | Halaman yang pernah dibuka tetap bisa dilihat saat offline. Tampilkan halaman `/offline` untuk halaman lain. | M |
| FR-PWA-03 | Antrian sinkronisasi offline untuk check-in/out (checklist dan foto). | S |
| FR-PWA-04 | Web Push untuk notifikasi staff dan Owner (kunci VAPID). | S |

---

## 6. Aturan Bisnis & Parameter

### 6.1 Parameter per properti (bisa diatur)

| Kode | Parameter | Default di mockup |
|---|---|---|
| P-01 | Jam check-in / check-out | 14.00 / 12.00 |
| P-02 | Masa hold booking | 24 jam |
| P-03 | Tanggal jatuh tempo | Tanggal 1 (opsi di booking: 1 atau 10) |
| P-04 | Invoice terbit sebelum jatuh tempo | 7 hari |
| P-05 | Denda keterlambatan | Rp 50.000 / hari |
| P-06 | Deposit standar | Rp 1.000.000 *(booking memakai Rp 1.500.000, lihat T-01)* |
| P-07 | Batas diskon tanpa approval Owner | Rp 100.000 |
| P-08 | Rekening pembayaran | Bank, nomor rekening, atas nama (PT Antasena Tropical) |
| P-09 | Target pendapatan bulanan | Bogor Rp 42 jt, Ciledug Rp 26 jt |

### 6.2 Aturan bisnis

| ID | Aturan |
|---|---|
| BR-01 | Satu kamar hanya boleh punya satu kontrak/booking aktif pada periode yang sama. |
| BR-02 | Booking yang belum dibayar booking fee-nya setelah masa hold (P-02) batal otomatis, dan kamar kembali Available. |
| BR-03 | Pembayaran sebelum check-in = (sewa bulan pertama − diskon) + deposit − booking fee. |
| BR-04 | Nilai kontrak = sewa bulanan × durasi − diskon. |
| BR-05 | Diskon > P-07 memerlukan persetujuan Owner. |
| BR-06 | Harga kamar yang baru hanya berlaku untuk kontrak baru. Kontrak berjalan memakai harga saat kontrak dibuat. |
| BR-07 | Perubahan harga oleh selain Owner harus disetujui Owner dan memiliki tanggal berlaku. |
| BR-08 | Perubahan status kamar secara manual wajib disertai alasan. |
| BR-09 | Check-in hanya boleh dilakukan bila kontrak Active, deposit lunas, data dan KTP lengkap, dan ada minimal 3 foto kondisi kamar. |
| BR-10 | Refund deposit = deposit − biaya kerusakan − tunggakan. Bila negatif, terbitkan invoice kekurangan. |
| BR-11 | Refund di atas ambang memerlukan persetujuan Owner (ambang perlu dikonfirmasi, lihat T-04). |
| BR-12 | Invoice terbit otomatis pada H-P-04 sebelum jatuh tempo. |
| BR-13 | Invoice yang melewati jatuh tempo dan belum Paid berubah menjadi Overdue, dan denda P-05 bertambah per hari (aturan masa tenggang dan batas maksimal denda perlu dikonfirmasi, lihat T-02). |
| BR-14 | Invoice Paid tidak boleh diubah. Koreksi memakai credit note. |
| BR-15 | Penolakan bukti transfer wajib disertai alasan, dan status invoice kembali Unpaid. |
| BR-16 | Pembatalan invoice dan penghapusan denda oleh Staff harus melalui persetujuan Owner. |
| BR-17 | NIK unik di seluruh sistem. NIK yang diblacklist tidak bisa dipakai untuk booking tanpa persetujuan Owner. |
| BR-18 | Blacklist oleh Staff harus diajukan dengan alasan dan bukti, lalu disetujui Owner. |
| BR-19 | Staff hanya melihat dan mengubah data di properti tempat ia ditugaskan, sesuai izin di properti tersebut. |
| BR-20 | Petugas tiket hanya boleh dipilih dari staff yang punya `ticket.handle` di properti tiket. |
| BR-21 | Tiket hanya menjadi Ditutup setelah dikonfirmasi tenant (rating), atau ditutup otomatis setelah N hari tanpa respons (N perlu dikonfirmasi). |
| BR-22 | Audit log bersifat append-only. |
| BR-23 | Nomor kamar unik per properti. Bebas 1–5 karakter huruf/angka (mis. 118, 118A, A1). |
| BR-24 | Kode properti 3 huruf kapital, unik, dan tidak dapat diubah. |

---

## 7. Siklus Status (State Machine)

### 7.1 Kamar

```mermaid
stateDiagram-v2
    [*] --> Available: kamar dibuat
    Available --> Reserved: booking/kontrak aktif
    Reserved --> Available: booking batal / hold habis
    Reserved --> Occupied: check-in
    Occupied --> Cleaning: check-out
    Cleaning --> Available: selesai dibersihkan (manual)
    Available --> Maintenance: manual + alasan
    Occupied --> Maintenance: kerusakan berat (manual + alasan)
    Maintenance --> Available: perbaikan selesai
    Maintenance --> Occupied: perbaikan selesai (masih dihuni)
```
Status: `Available`, `Reserved`, `Occupied`, `Maintenance`, `Cleaning`.
Catatan: saat ini mockup mengizinkan perubahan manual ke status apa pun. Backend sebaiknya membatasi perubahan sesuai diagram di atas, misalnya tidak boleh Occupied → Available tanpa check-out.

### 7.2 Tenant

```mermaid
stateDiagram-v2
    [*] --> Reserved: booking dibuat
    Reserved --> Active: check-in
    Active --> Checked_out: check-out
    Checked_out --> Reserved: booking baru
    Reserved --> Blacklisted: blacklist disetujui
    Active --> Blacklisted: blacklist disetujui
    Checked_out --> Blacklisted: blacklist disetujui
```

### 7.3 Booking / Kontrak (usulan, mockup belum memisahkan entitas ini)

```mermaid
stateDiagram-v2
    [*] --> Draft
    Draft --> Menunggu_Approval: diskon > batas / NIK blacklist
    Menunggu_Approval --> Draft: ditolak (revisi)
    Menunggu_Approval --> Hold: disetujui
    Draft --> Hold: disimpan
    Hold --> Batal: hold habis tanpa booking fee
    Hold --> Menunggu_TTD: booking fee dibayar
    Menunggu_TTD --> Active: kontrak bertanda tangan diunggah
    Active --> Berjalan: check-in
    Berjalan --> Diperpanjang: perpanjangan disetujui
    Berjalan --> Selesai: check-out
    Diperpanjang --> Selesai: check-out
```

### 7.4 Invoice

```mermaid
stateDiagram-v2
    [*] --> Unpaid: terbit H-7
    Unpaid --> Pending: bukti transfer diunggah
    Pending --> Paid: diverifikasi
    Pending --> Unpaid: ditolak (alasan wajib)
    Unpaid --> Overdue: lewat jatuh tempo
    Overdue --> Pending: bukti transfer diunggah
    Unpaid --> Paid: bayar tunai
    Overdue --> Paid: bayar tunai
    Unpaid --> Cancelled: dibatalkan (approval)
    Overdue --> Cancelled: dibatalkan (approval)
    Paid --> Paid: koreksi via credit note
```
Catatan: invoice Pending yang ditolak setelah jatuh tempo harus kembali ke **Overdue**, bukan Unpaid.

### 7.5 Tiket keluhan

```mermaid
stateDiagram-v2
    [*] --> Baru: tenant melapor
    Baru --> Diproses: ditugaskan / diubah staff
    Diproses --> Menunggu_suku_cadang
    Menunggu_suku_cadang --> Diproses
    Diproses --> Selesai: staff tandai selesai
    Menunggu_suku_cadang --> Selesai
    Selesai --> Ditutup: tenant beri rating
    Selesai --> Diproses: tenant "masih bermasalah"
```

### 7.6 Permintaan approval

```mermaid
stateDiagram-v2
    [*] --> Menunggu
    Menunggu --> Disetujui: Owner/Super Admin
    Menunggu --> Ditolak: Owner/Super Admin
    Menunggu --> Dibatalkan: dibatalkan pengaju (usulan)
    Disetujui --> [*]: aksi dieksekusi otomatis
```

---

## 8. Alur Proses Bisnis Utama

### 8.1 Siklus hidup penghuni (end-to-end)

```mermaid
flowchart LR
    A[Calon penghuni datang] --> B[Staff daftarkan tenant<br/>foto KTP & diri, cek NIK]
    B -->|NIK blacklist| X[Ajukan approval Owner]
    B --> C[Booking: pilih kamar Available]
    C --> D[Detail kontrak<br/>deposit, fee, diskon]
    D -->|diskon > batas| Y[Approval Owner]
    D --> E[Hold kamar 24 jam]
    E -->|fee tidak dibayar| Z[Booking batal<br/>kamar Available]
    E --> F[Cetak kontrak, TTD, unggah<br/>Kamar Reserved]
    F --> G[Bayar sewa + deposit]
    G --> H[Check-in: checklist + min. 3 foto<br/>Kamar Occupied]
    H --> I[Siklus bulanan:<br/>invoice H-7 → bayar → verifikasi]
    I --> J{Kontrak habis ≤ 30 hari}
    J -->|perpanjang| I
    J -->|tidak| K[Check-out: inspeksi, hitung refund<br/>Kamar Cleaning]
    K --> L[Refund / invoice kekurangan]
```

### 8.2 Siklus tagihan bulanan

```mermaid
sequenceDiagram
    participant S as Scheduler
    participant API
    participant T as Tenant
    participant St as Staff
    participant O as Owner
    S->>API: H-7 jatuh tempo: buat invoice (sewa + listrik + air)
    API-->>T: Notifikasi invoice (WA/Push)
    T->>API: Unggah bukti transfer
    API-->>St: Notifikasi "menunggu verifikasi"
    alt Bukti valid
        St->>API: Setujui
        API-->>T: Kuitansi PDF
    else Tidak valid
        St->>API: Tolak + alasan
        API-->>T: Minta unggah ulang
    end
    S->>API: Harian: tandai Overdue, tambah denda
    St->>API: Ajukan hapus denda
    API-->>O: Permintaan approval
    O->>API: Setujui / tolak
```

### 8.3 Alur keluhan

1. Tenant mengirim laporan dari portal. Status Baru, dan notifikasi dikirim ke staff properti.
2. Staff menugaskan petugas. Status Diproses (opsional: kamar dijadikan Maintenance).
3. Petugas mengirim catatan, misalnya jadwal kedatangan atau menunggu suku cadang.
4. Petugas menandai Selesai.
5. Tenant memberi rating (Ditutup) atau membuka kembali tiketnya (Diproses).

### 8.4 Alur approval

Staff atau Super Admin mengajukan permintaan → Owner menerima notifikasi → Owner menyetujui atau menolak dengan catatan → sistem mengeksekusi perubahan → audit log dicatat → pengaju menerima notifikasi.

---

## 9. Model Data Konseptual

Mockup menggabungkan tenant, kontrak, dan tagihan di satu objek. Untuk produksi, data perlu dinormalisasi seperti berikut.

```mermaid
erDiagram
    PROPERTY ||--o{ ROOM : memiliki
    PROPERTY ||--|| PROPERTY_SETTING : memiliki
    PROPERTY ||--o{ STAFF_ASSIGNMENT : ditugaskan
    USER ||--o{ STAFF_ASSIGNMENT : punya
    ROOM_TYPE ||--o{ ROOM : tipe
    ROOM ||--o{ CONTRACT : disewa
    TENANT ||--o{ CONTRACT : menyewa
    CONTRACT ||--o{ INVOICE : ditagih
    INVOICE ||--o{ INVOICE_LINE : rincian
    INVOICE ||--o{ PAYMENT : dibayar
    INVOICE ||--o{ CREDIT_NOTE : dikoreksi
    CONTRACT ||--o{ INSPECTION : "check-in/out"
    INSPECTION ||--o{ INSPECTION_ITEM : item
    CONTRACT ||--o| DEPOSIT_SETTLEMENT : refund
    ROOM ||--o{ METER_READING : meter
    TENANT ||--o{ TICKET : melapor
    TICKET ||--o{ TICKET_UPDATE : riwayat
    USER ||--o{ APPROVAL_REQUEST : mengajukan
    USER ||--o{ AUDIT_LOG : aksi
    ROOM ||--o{ ROOM_STATUS_HISTORY : riwayat
    ROOM ||--o{ PRICE_CHANGE : harga
```

### 9.1 Atribut entitas utama

| Entitas | Atribut penting |
|---|---|
| **Property** | id, code (3 huruf, unik), name, city, address, maps_url, pic_user_id, phone, floors, room_capacity, facilities[], photos[], is_active |
| **PropertySetting** | property_id, check_in_time, check_out_time, hold_hours, due_day, invoice_lead_days, late_fee_per_day, late_fee_cap*, grace_days*, default_deposit, discount_cap, refund_cap*, bank_name, account_no, account_name, monthly_target |
| **RoomType** | id, property_id, name (Standard/Deluxe/Suite), default_area, default_monthly, default_daily |
| **Room** | id, property_id, room_type_id, number, floor, area, monthly_price, daily_price, facilities[], meter_type (TOKEN/POSTPAID/INCLUDED), meter_no, status, photos[] |
| **RoomStatusHistory** | room_id, from, to, reason, user_id, at |
| **PriceChange** | room_id / room_type_id, old_price, new_price, effective_date, approval_id |
| **User** | id, name, email, phone, password_hash, role (SUPERADMIN/OWNER/STAFF), is_active |
| **StaffAssignment** | user_id, property_id, permissions[] |
| **Tenant** | id, full_name, nik (terenkripsi), phone (login OTP), emergency_name, emergency_phone, ktp_photo, selfie_photo, status, blacklist_reason |
| **Contract** | id, no, tenant_id, room_id, start_date, end_date, months, monthly_rent, deposit, booking_fee, first_month_discount, due_day, late_fee_per_day, status, hold_until, signed_file, approval_id, renewed_from_id |
| **Invoice** | id, no, contract_id, period (YYMM), issue_date, due_date, rent, electricity, water, late_fee, discount, total, status, method, cancelled_reason |
| **Payment** | id, invoice_id, method (TRANSFER/CASH), amount, proof_file, status (PENDING/APPROVED/REJECTED), reject_reason, verified_by, verified_at, receipt_file |
| **CreditNote** | id, invoice_id, amount, reason, created_by |
| **MeterReading** | room_id, period, start_kwh, end_kwh, tariff, amount, water_amount |
| **Inspection** | id, contract_id, type (CHECKIN/CHECKOUT), items[{name, condition, damage_cost}], photos[], report_pdf, done_by, done_at, offline_synced_at |
| **DepositSettlement** | contract_id, deposit, damage_total, arrears_total, refund_amount, shortfall_invoice_id, approval_id, paid_at |
| **Ticket** | id, property_id, room_id, tenant_id, category, priority, title, detail, photos[], visit_window, allow_enter, status, assignee_id, sla_due_at, rating, created_at |
| **TicketUpdate** | ticket_id, by, text, status_change, at |
| **ApprovalRequest** | id, type, subject_ref (entitas dan id), payload (JSON), amount, reason, attachments[], requested_by, property_id, status, decided_by, decision_note, decided_at |
| **AuditLog** | id, at, user_id, role, action, entity, entity_id, before (JSON), after (JSON), property_id, ip |
| **Notification** | id, user_id/tenant_id, channel (PUSH/WA/IN_APP), text, read_at |

\* Field yang belum ada di mockup tetapi diperlukan untuk menjawab temuan di bagian 14.

---

## 10. Matriks Hak Akses

### 10.1 Daftar izin (dari `lib/roles.ts`)

| Izin | Arti | Super Admin | Owner | Staff (penuh) |
|---|---|:-:|:-:|:-:|
| `property.manage` | Tambah/ubah properti & pengaturan | ✓ | | |
| `room.create` | Tambah kamar | ✓ | | ✓ |
| `room.status` | Ubah status kamar manual | ✓ | | ✓ |
| `room.price` | Ubah harga kamar (Owner langsung, Super Admin mengajukan) | ✓ | ✓ | |
| `tenant.create` | Daftar & edit tenant | ✓ | | ✓ |
| `tenant.blacklist` | Blacklist langsung | ✓ | ✓ | |
| `tenant.blacklist.request` | Ajukan blacklist | | | ✓ |
| `booking.create` | Buat booking & kontrak | ✓ | | ✓ |
| `checkin` | Proses check-in/out | ✓ | | ✓ |
| `payment.verify` | Verifikasi bukti, catat tunai, credit note | ✓ | | ✓ |
| `payment.cancel` | Batalkan invoice langsung | ✓ | | |
| `payment.cancel.request` | Ajukan pembatalan invoice | | | ✓ |
| `ticket.handle` | Tangani keluhan | ✓ | | ✓ |
| `approve` | Setujui/tolak permintaan | ✓ | ✓ | |
| `report.revenue` | Lihat laporan pendapatan | ✓ | ✓ | |
| `audit.view` | Lihat audit log | ✓ | ✓ | |
| `users.manage` | Kelola pengguna & akses | ✓ | | |

### 10.2 Izin staff per properti
Super Admin dapat memberikan kombinasi berikut per staff per properti: Ubah status kamar, Tambah kamar, Daftar tenant, Booking & kontrak, Check-in/out, Verifikasi bayar, Tangani keluhan, Ajukan blacklist, Ajukan batal invoice.

Contoh: **Andi** (teknisi) di Bogor punya status kamar, check-in/out, dan keluhan; di Ciledug hanya status kamar dan keluhan.

### 10.3 Aturan cakupan data
- Setiap query data operasional difilter berdasarkan `property_id ∈ cakupan pengguna`.
- Aksi pada sebuah record dicek terhadap izin di **properti record tersebut**, bukan izin global.
- Tenant hanya mengakses record dengan `tenant_id` miliknya.

---

## 11. Kebutuhan Non-Fungsional

| ID | Kategori | Kebutuhan |
|---|---|---|
| NFR-01 | Platform | PWA responsif untuk HP (≥ 360 px), tablet, dan laptop. Bisa dipasang di layar utama. Wajib HTTPS. |
| NFR-02 | Teknologi | Frontend Next.js 14 (App Router) + React 18 + TypeScript. Backend NestJS + PostgreSQL (REST API). Deploy ke Vercel atau Docker di cloud region Jakarta. |
| NFR-03 | Keamanan | JWT dengan masa berlaku dan refresh token, password di-hash (bcrypt/argon2), rate limit untuk login dan OTP, otorisasi di setiap endpoint, perlindungan CSRF/XSS. |
| NFR-04 | Privasi (UU PDP No. 27/2022) | NIK dan foto KTP dienkripsi saat disimpan, NIK ditampilkan tersamar, akses ke dokumen identitas dicatat, ada kebijakan retensi data tenant yang sudah keluar. |
| NFR-05 | Integritas | Perhitungan denda, refund, total invoice, dan cek bentrok dilakukan di server dalam transaksi database. Nominal uang disimpan sebagai integer Rupiah. |
| NFR-06 | Auditabilitas | Audit log append-only dan tidak bisa dihapus melalui aplikasi. |
| NFR-07 | Ketersediaan | Target uptime ≥ 99,5%. Backup database harian dengan retensi minimal 30 hari. |
| NFR-08 | Kinerja | Halaman utama tampil < 2 detik di jaringan 4G. Respons API p95 < 500 ms. |
| NFR-09 | Offline | Halaman yang pernah dibuka bisa diakses offline. Data check-in/out masuk antrian dan tersinkron otomatis. |
| NFR-10 | Aksesibilitas | Target WCAG 2.1 AA: label form, `aria-*`, navigasi keyboard, kontras warna (mockup sudah mulai menerapkan). |
| NFR-11 | Lokalisasi | Bahasa Indonesia, format Rupiah `Rp 1.500.000`, tanggal `DD-MM-YYYY`, zona waktu WIB (Asia/Jakarta). |
| NFR-12 | Skalabilitas | Mendukung penambahan properti baru tanpa perubahan kode (multi-properti sejak awal). |
| NFR-13 | Penyimpanan file | Foto dan dokumen disimpan di object storage (S3-compatible) dengan URL bertanda tangan. Foto dikompres di sisi klien sebelum diunggah. |
| NFR-14 | Ekspor | CSV kompatibel dengan Excel Indonesia (pemisah `;`, BOM UTF-8). PDF untuk kontrak, kuitansi, berita acara, dan laporan. |

---

## 12. Integrasi & Notifikasi

| Integrasi | Kegunaan | Status di mockup |
|---|---|---|
| WhatsApp (gateway resmi / WhatsApp Business API) | OTP login tenant, notifikasi invoice, pengingat jatuh tempo, keputusan bukti bayar, status tiket | Disebut, belum diimplementasi |
| Web Push (VAPID) | Notifikasi staff (tiket baru, bukti bayar masuk) dan Owner (approval baru) | Disebut, belum diimplementasi |
| Generator PDF | Kontrak, kuitansi, berita acara check-in, laporan | Memakai `window.print()` |
| Object storage | Foto KTP, foto kamar, bukti transfer, kontrak bertanda tangan | Belum ada |
| Scheduler / job | Terbit invoice H-7, tandai Overdue dan denda harian, batalkan hold yang kedaluwarsa, pengingat kontrak habis, eskalasi SLA tiket | Belum ada |

### Matriks notifikasi (usulan)

| Peristiwa | Penerima | Kanal |
|---|---|---|
| Invoice terbit | Tenant | WA + in-app |
| H-1 jatuh tempo / Overdue | Tenant | WA |
| Bukti transfer diunggah | Staff properti (`payment.verify`) | Push |
| Bukti disetujui/ditolak | Tenant | WA + in-app |
| Permintaan approval baru | Owner (dan Super Admin) | Push |
| Keputusan approval | Pengaju | Push |
| Tiket baru / Darurat | Staff (`ticket.handle`) | Push (+ WA untuk Darurat) |
| Update tiket | Tenant | In-app (+ WA) |
| Kontrak habis ≤ 30 hari | Staff, Tenant | Push / WA |
| Hold booking hampir habis | Staff | Push |

---

## 13. Usulan Endpoint API

Prefix `/api/v1`. Semua endpoint pengelola memerlukan JWT dan pemeriksaan izin per properti.

| Modul | Endpoint |
|---|---|
| Auth | `POST /auth/login`, `POST /auth/otp/request`, `POST /auth/otp/verify`, `POST /auth/refresh`, `POST /auth/logout`, `GET /me` |
| Users | `GET/POST /users`, `PATCH /users/:id`, `PUT /users/:id/assignments`, `GET/PUT /roles/staff/ceiling` |
| Properti | `GET/POST /properties`, `GET/PATCH /properties/:id`, `GET/PUT /properties/:id/settings` |
| Kamar | `GET /properties/:id/rooms`, `POST /rooms` (satu kamar/bulk), `PATCH /rooms/:id`, `POST /rooms/:id/status`, `POST /rooms/:id/price-changes`, `GET /room-types` |
| Tenant | `GET/POST /tenants`, `GET/PATCH /tenants/:id`, `GET /tenants/check-nik?nik=`, `POST /tenants/:id/blacklist` |
| Kontrak | `GET /contracts?expiring=30`, `POST /contracts` (booking), `POST /contracts/:id/pay-fee`, `GET /contracts/:id/pdf`, `POST /contracts/:id/signed`, `POST /contracts/:id/renew`, `GET /rooms/:id/availability?from=&to=` |
| Check-in/out | `GET /inspections/today`, `POST /contracts/:id/checkin`, `POST /contracts/:id/checkout/preview`, `POST /contracts/:id/checkout` |
| Tagihan | `GET /invoices?status=&property=`, `GET /invoices/:id`, `POST /invoices/:id/payments` (unggah bukti/tunai), `POST /payments/:id/approve`, `POST /payments/:id/reject`, `POST /invoices/:id/cancel`, `POST /invoices/:id/credit-notes`, `GET /invoices/:id/receipt`, `POST /meter-readings` |
| Approval | `GET /approvals?status=`, `POST /approvals`, `POST /approvals/:id/decide` |
| Keluhan | `GET/POST /tickets`, `PATCH /tickets/:id` (assign/status), `POST /tickets/:id/updates`, `POST /tickets/:id/rating`, `POST /tickets/:id/reopen` |
| Dashboard & Laporan | `GET /dashboard?property=`, `GET /reports/revenue?from=&to=&property=`, `GET /reports/occupancy`, `GET /reports/aging`, `GET /reports/:type/export?format=csv` |
| Audit | `GET /audit-logs?q=&from=&to=&property=` |
| Portal tenant | `GET /portal/me`, `GET /portal/invoices`, `POST /portal/invoices/:id/proof`, `GET /portal/contract`, `POST /portal/contract/renewal`, `GET/POST /portal/tickets` |
| Notifikasi | `GET /notifications`, `POST /notifications/:id/read`, `POST /push/subscribe` |

---

## 14. Temuan: Gap & Inkonsistensi Mockup

Tingkat: **Tinggi** = memblokir logika bisnis inti; **Sedang** = perlu diputuskan sebelum modul dibangun; **Rendah** = kosmetik atau data contoh.

| ID | Temuan | Lokasi | Tingkat | Rekomendasi |
|---|---|---|:-:|---|
| T-01 | **Deposit tidak konsisten:** pengaturan properti Rp 1.000.000, booking dan check-in Rp 1.500.000, portal tenant Rp 1.000.000. | `properti/baru`, `booking`, `checkin`, `portal` | Sedang | Deposit default diambil dari pengaturan properti dan bisa diubah per kontrak. Konfirmasi apakah deposit = 1× sewa atau nominal tetap. |
| T-02 | **Perhitungan denda tidak konsisten:** Dimas telat 9 hari didenda Rp 400.000 (seharusnya Rp 450.000), Sari telat 4 hari Rp 200.000, Andi Saputra Overdue tanpa denda. | `lib/data.ts` | Tinggi | Tetapkan rumus resmi: masa tenggang (hari), batas maksimal denda, dan apakah dihitung dari sewa saja. |
| T-03 | **Tidak ada input meter listrik/air**, padahal invoice memuat komponen listrik dan air serta kamar punya jenis meter. | `kamar/baru`, `tagihan` | Tinggi | Tambahkan fitur pencatatan meter bulanan (staff, dengan foto meter) sebelum invoice terbit; tarif per kWh dan air di pengaturan properti. Kamar dengan token prabayar atau "termasuk sewa" tidak ditagih listrik. |
| T-04 | **Ambang refund tidak masuk akal:** approval refund hanya bila > Rp 2.000.000, padahal deposit maksimal Rp 1.500.000; audit log justru menunjukkan Owner menyetujui refund Rp 1.000.000. | `checkin`, `lib/data.ts` | Sedang | Konfirmasi: semua refund perlu approval, atau ambang dijadikan parameter properti. |
| T-05 | **Pemisahan tugas:** Super Admin punya izin `approve` dan juga mengajukan perubahan harga, sehingga bisa menyetujui permintaannya sendiri. | `roles.ts`, `persetujuan` | Tinggi | Larang menyetujui permintaan sendiri. Konfirmasi apakah Super Admin boleh menyetujui atau hanya Owner. |
| T-06 | **Tenant dan kontrak tergabung** dalam satu objek: satu tenant hanya punya satu kamar dan satu tanggal berakhir, tanpa riwayat kontrak. | `lib/data.ts` | Tinggi | Pisahkan entitas Contract (lihat bagian 9). |
| T-07 | **Harga harian ada, tetapi tidak ada sewa harian:** durasi booking hanya 1/3/6/12 bulan. | `kamar`, `booking` | Sedang | Konfirmasi apakah sewa harian/mingguan masuk lingkup. Bila ya, perlu alur dan perhitungan invoice tersendiri. |
| T-08 | **Matriks "Batas maksimal peran Staff"** (Kamar & harga: Buat = tidak) bertentangan dengan izin staff `room.create`, dan matriks ini tidak ditegakkan. | `pengaturan`, `roles.ts` | Sedang | Definisikan pemetaan Modul × Aksi ke izin, lalu tegakkan sebagai batas atas. |
| T-09 | **Laporan pendapatan tidak mengikuti filter properti dan tidak punya pilihan periode** (selalu Okt–Des, total semua properti). | `laporan` | Sedang | Tambahkan filter periode dan properti; data dihitung dari invoice Paid. |
| T-10 | **Target pendapatan tidak bisa diatur** dari UI. | `dashboard` | Rendah | Tambahkan ke pengaturan properti (P-09). |
| T-11 | **Check-in/out memakai data tetap** (Kamar 302 dan 203) tanpa daftar jadwal; daftar item checklist sama untuk semua kamar. | `checkin` | Sedang | Daftar jadwal dari kontrak; item checklist diambil dari fasilitas kamar. |
| T-12 | **Hold booking 24 jam** disebut, tetapi tidak ada tampilan sisa waktu hold, status hold, atau pembayaran booking fee. | `booking` | Tinggi | Tambahkan status Hold, hitung mundur, pencatatan booking fee, dan job pembatalan otomatis. |
| T-13 | **Diskon > batas** hanya menampilkan peringatan, sedangkan wizard tetap bisa dilanjutkan sampai kontrak aktif. | `booking` | Sedang | Kontrak berstatus "Menunggu Approval" sampai Owner memutuskan. |
| T-14 | **Alur perpanjangan kontrak** belum didefinisikan (tombol "Perpanjang" dan "Ajukan perpanjangan" belum berfungsi). | `booking`, `portal/kontrak` | Sedang | Definisikan: harga lama atau baru, kontrak baru atau addendum, perlakuan deposit. |
| T-15 | **Ubah status manual tanpa batasan** (misalnya Occupied → Available tanpa check-out). | `kamar` | Sedang | Terapkan transisi yang diizinkan (bagian 7.1). |
| T-16 | **Tolak bukti setelah jatuh tempo** mengembalikan status ke Unpaid, bukan Overdue. | `tagihan` | Rendah | Status dihitung ulang berdasarkan tanggal. |
| T-17 | **Pencarian global, notifikasi (lonceng), "Edit properti", "Ubah pengaturan", "Tambah pengguna", "Riwayat tenant", "Edit data tenant"** belum berfungsi (hanya tombol). | Beberapa halaman | Sedang | Masukkan ke backlog sebagai fitur. |
| T-18 | **Staff tidak bisa mengajukan perubahan harga** kamar yang sudah ada (hanya lewat harga khusus saat tambah kamar). | `kamar` | Rendah | Konfirmasi kebutuhan. |
| T-19 | **Tiket tidak terhubung ke status kamar**, dan tidak ada penanda SLA terlewati. | `keluhan` | Rendah | FR-M12-10 dan FR-M12-11. |
| T-20 | **Tiket "Selesai" tanpa respons tenant** tidak pernah menjadi Ditutup. | `tickets.ts` | Rendah | Tutup otomatis setelah N hari. |
| T-21 | **Pembayaran hanya transfer manual & tunai**; verifikasi manual 1×24 jam. | `tagihan`, `portal/tagihan` | Sedang | Pertimbangkan VA/QRIS dengan rekonsiliasi otomatis (fase 2). |
| T-22 | **Autentikasi mockup** memakai cookie `role` dan `uid` tanpa verifikasi; peran bisa dipalsukan. | `login`, `middleware.ts` | Tinggi (produksi) | Ganti dengan JWT dari backend dan validasi di API (FR-M1-10). |
| T-23 | **Data contoh tidak sinkron:** halaman check-in menyebut "2 check-in · 1 check-out" dengan check-out Bayu Santoso (Kamar 203), sedangkan agenda menyebut check-out Rizky Hidayat (Kamar 107 Ciledug). | `checkin`, `lib/data.ts` | Rendah | Abaikan; akan digantikan data API. |
| T-24 | **Rekening di portal tenant tertulis tetap** (BCA 000-000-0000), tidak diambil dari pengaturan properti. | `portal/tagihan` | Rendah | Ambil dari PropertySetting. |

---

## 15. Pertanyaan Terbuka untuk Stakeholder

| No | Pertanyaan | Terkait | Ditujukan ke |
|---|---|---|---|
| Q-01 | Bagaimana rumus denda resmi: ada masa tenggang? ada batas maksimal (mis. maks. 10% sewa)? | T-02 | Owner |
| Q-02 | Berapa deposit standar, dan apakah bisa berbeda per tipe kamar? | T-01 | Owner |
| Q-03 | Apakah setiap refund deposit perlu persetujuan Owner, atau hanya di atas nominal tertentu? | T-04 | Owner |
| Q-04 | Apakah Super Admin boleh menyetujui permintaan, atau persetujuan hanya oleh Owner? | T-05 | Owner |
| Q-05 | Bagaimana penagihan listrik dan air: meter per kamar, tarif per kWh, biaya air tetap atau per meter? | T-03 | Owner, Staff |
| Q-06 | Apakah sewa harian/mingguan termasuk lingkup fase 1? | T-07 | Owner |
| Q-07 | Bagaimana kebijakan perpanjangan kontrak (harga, deposit, dokumen)? | T-14 | Owner |
| Q-08 | Apakah booking fee bisa dikembalikan bila calon penghuni batal? | FR-M5-08 | Owner |
| Q-09 | Apakah perlu payment gateway (VA/QRIS) di fase 1? Penyedia mana yang dipilih? | T-21 | Owner |
| Q-10 | Penyedia WhatsApp mana yang dipakai (resmi Meta/BSP), dan berapa anggarannya? | Bagian 12 | Owner |
| Q-11 | Apakah tanda tangan elektronik (mis. Privy/PeruriSign) diperlukan, atau cukup tanda tangan basah lalu diunggah? | FR-M5-09 | Owner |
| Q-12 | Berapa lama data dan foto KTP tenant yang sudah keluar disimpan? | NFR-04 | Owner, Legal |
| Q-13 | Apakah satu tenant bisa menyewa lebih dari satu kamar secara bersamaan? | T-06 | Owner |
| Q-14 | Apakah tarif pajak (PPN/PB1) perlu muncul di invoice? | M7 | Owner, Keuangan |
| Q-15 | Berapa hari tiket "Selesai" tertutup otomatis bila tenant tidak merespons? | T-20 | Owner |
| Q-16 | Apakah ada pendapatan "lain-lain" (laundry, parkir mobil, tamu menginap) yang perlu ditagih lewat invoice? | Laporan "Lain" | Owner |

---

## 16. Rencana Tahapan Pengembangan

Rincian story, task, dan story point ada di [Sprint-Backlog-Antasena-Smart-Kost.md](Sprint-Backlog-Antasena-Smart-Kost.md). Satu sprint = 2 minggu.

### Fase 0 — Persiapan (Sprint 0, 2 minggu)
- Konfirmasi Q-01 s.d. Q-16 dan finalisasi dokumen ini.
- Desain skema database, kontrak API (OpenAPI), dan setup CI/CD serta lingkungan staging.

### Fase 1 — MVP Operasional (Sprint 1–6, ±13 minggu)

| Sprint | Fokus | Modul |
|---|---|---|
| 1 | Fondasi: auth JWT, pengguna, penugasan staff, otorisasi per properti, audit log, kerangka approval | M1, M10, M11 |
| 2 | Master data: properti dan pengaturan, tipe kamar, kamar (single & bulk), denah dan status | M2, M3 |
| 3 | Tenant (cek NIK, blacklist), booking dan kontrak (cek bentrok, hold, PDF, unggah TTD) | M4, M5 |
| 4 | Tagihan: job invoice H-7, meter reading, Overdue dan denda, verifikasi bukti, tunai, kuitansi, credit note | M7 |
| 5 | Check-in/out (checklist, foto, refund, invoice kekurangan) dan perpanjangan kontrak | M5, M6 |
| 6 | Approval lengkap, dashboard, laporan (dengan periode & properti), ekspor CSV/PDF, UAT, go-live | M8, M9, M10 |

Tagihan dikerjakan sebelum check-in/out karena check-in mensyaratkan deposit lunas, dan check-out memerlukan data tunggakan.

### Fase 2 — Penghuni & Notifikasi (Sprint 7–8, 4 minggu)
- Portal tenant dengan login OTP WhatsApp, unggah bukti, unduh kuitansi dan kontrak.
- Modul keluhan dengan SLA, eskalasi, dan tautan ke status kamar.
- Web Push dan notifikasi WhatsApp.
- Sinkronisasi offline untuk check-in/out.
- Pengajuan perpanjangan kontrak dari portal penghuni.

### Fase 3 — Pengembangan Lanjutan (opsional)
- Payment gateway (VA/QRIS) dengan rekonsiliasi otomatis.
- Tanda tangan elektronik.
- Sewa harian/mingguan.
- Pencatatan pengeluaran operasional untuk laporan laba-rugi per properti.

### Definition of Done (umum)
- Kriteria penerimaan pada FR terkait terpenuhi dan diuji QA.
- Otorisasi diuji untuk setiap peran, termasuk upaya akses lintas properti.
- Aksi yang tercantum di FR-M11-02 tercatat di audit log.
- Unit test untuk logika finansial (denda, refund, total invoice, nilai kontrak) dengan cakupan ≥ 90%.

---

## 17. Lampiran

### 17.1 Glosarium

| Istilah | Arti |
|---|---|
| Tenant / Penghuni | Orang yang menyewa kamar |
| Hold | Penahanan kamar sementara setelah booking dibuat, sebelum booking fee dibayar |
| Booking fee | Uang tanda jadi, dipotong dari pembayaran pertama |
| Deposit | Uang jaminan yang dikembalikan saat check-out setelah dikurangi kerusakan dan tunggakan |
| Credit note | Dokumen koreksi untuk invoice yang sudah Paid |
| Aging | Pengelompokan tunggakan berdasarkan lama keterlambatan |
| SLA | Batas waktu respons penanganan keluhan |
| PIC | Penanggung jawab properti |
| PWA | Progressive Web App, aplikasi web yang bisa dipasang seperti aplikasi HP |

### 17.2 Ringkasan data contoh di mockup
- **Properti:** BGR (Kost Living Bogor, Jl. Pajajaran No. 18, 3 lantai, 30 kamar, PIC Budi); CLD (Kost Living Ciledug, Jl. HOS Cokroaminoto No. 7, 2 lantai, 18 kamar, PIC Lia).
- **Harga:** Bogor Rp 1.500.000 (lantai 1), naik Rp 50.000 per lantai; Ciledug Rp 1.400.000; harian Rp 150.000.
- **Pendapatan Jul–Des 2026:** Rp 55,1 jt → Rp 64,2 jt (Bogor Rp 39,8 jt + Ciledug Rp 24,4 jt pada bulan Desember). Target Desember Rp 68 jt (pencapaian ±94%).
- **Invoice Desember:** 9 invoice — 3 Paid, 2 Pending, 3 Overdue, 1 Unpaid.
- **Approval menunggu:** 4 (hapus denda, diskon, perubahan harga, blacklist).
- **Tiket:** 4 contoh (AC, air, WiFi, lampu).

### 17.3 Referensi file mockup

| Area | File |
|---|---|
| Konfigurasi peran & izin | `lib/roles.ts`, `middleware.ts`, `lib/session.ts`, `components/RoleProvider.tsx` |
| Data contoh & tipe | `lib/data.ts`, `lib/tickets.ts` |
| Navigasi | `components/Sidebar.tsx` (Sidebar, BottomNav, Topbar) |
| Halaman pengelola | `app/(app)/*/page.tsx` |
| Portal penghuni | `app/(tenant)/portal/**/page.tsx` |
| PWA | `public/manifest.webmanifest`, `public/sw.js`, `components/RegisterSW.tsx`, `app/offline/page.tsx` |
