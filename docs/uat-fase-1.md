# Skenario UAT Fase 1

UAT dijalankan oleh Owner dan 2 staff di lingkungan staging yang memakai data hasil migrasi (atau data seed). Tiap skenario dicatat **Lolos / Gagal**. Untuk yang gagal, isi tabel temuan di akhir dokumen.

**Kriteria selesai:** tidak ada temuan berprioritas Kritis atau Tinggi yang masih terbuka.

| Prioritas | Arti |
|---|---|
| Kritis | Data salah atau hilang (uang, kontrak, status kamar), atau pengguna bisa melihat/mengubah di luar haknya |
| Tinggi | Alur utama tidak bisa diselesaikan dan tidak ada jalan lain |
| Sedang | Alur bisa diselesaikan tapi membingungkan atau perlu langkah tambahan |
| Rendah | Tampilan, teks, atau kenyamanan |

Akun staging (data seed): Super Admin `admin@antasena.id`, Owner `rina@antasena.id`, Staff `budi@antasena.id` (BGR & DPK), dan `lia@antasena.id` (CLD).

---

## A. Staff

| No | Skenario | Langkah | Hasil yang diharapkan |
|---|---|---|---|
| A1 | Login & cakupan | Login sebagai staff. Buka Kamar, Tenant, dan Tagihan. | Hanya properti yang ditugaskan yang tampil. Halaman Persetujuan dan Audit tidak ada di menu. |
| A2 | Tugas hari ini | Buka Dashboard. | Daftar check-in/out hari ini, bukti transfer menunggu verifikasi, booking yang belum selesai, dan kamar Cleaning/Maintenance. Angka sama dengan badge di menu. |
| A3 | Ubah status kamar | Kamar → pilih kamar Cleaning → ubah ke Available. | Status berubah, tercatat di Audit Log. Kamar Occupied tidak bisa diubah ke Available. |
| A4 | Daftar tenant | Tenant → Daftar baru, isi NIK, HP, unggah KTP & selfie. | Tenant tersimpan. NIK atau HP yang dobel ditolak dengan pesan jelas. |
| A5 | Booking sampai kontrak | Booking kamar Available → catat booking fee → buat kontrak → unduh PDF → unggah kontrak bertanda tangan. | Kamar Reserved, kontrak Active, invoice pertama terbit. |
| A6 | Booking bentrok | Booking kamar yang sudah dipesan di tanggal yang sama. | Ditolak, ditunjukkan booking yang bentrok. |
| A7 | Verifikasi pembayaran | Tagihan → bukti menunggu → setujui; ulangi dengan menolak + alasan. | Disetujui: invoice Paid dan kuitansi bisa diunduh. Ditolak: invoice tetap belum bayar dan alasan tersimpan. |
| A8 | Pembayaran tunai | Catat pembayaran tunai sebagian, lalu sisanya. | Sisa tagihan berkurang. Invoice Paid setelah lunas. |
| A9 | Catat meter | Catat meter listrik kamar Postpaid. Coba angka lebih kecil dari bulan lalu. | Baris listrik di invoice terisi. Meter mundur ditolak. |
| A10 | Ajukan pembatalan/hapus denda | Ajukan hapus denda di invoice Overdue. | Approval masuk ke Owner. Invoice tidak berubah sampai disetujui. |
| A11 | Check-in | Check-in → isi checklist, minimal 3 foto → simpan. Coba kontrak yang invoice pertamanya belum dibayar. | Kamar Occupied, berita acara PDF bisa diunduh. Syarat yang kurang ditampilkan. |
| A12 | Check-out | Check-out → checklist + kerusakan → lihat perhitungan refund → konfirmasi. | Refund = deposit − kerusakan − tunggakan. Kamar Cleaning, kontrak Selesai. Refund di atas ambang menunggu approval. |
| A13 | Perpanjangan | Dari panel kontrak akan habis → Perpanjang 6 bulan → unggah kontrak bertanda tangan. | Kontrak baru mulai tepat di tanggal berakhir kontrak lama. Deposit tidak ditagih lagi. |
| A14 | Ajukan blacklist | Ajukan blacklist tenant dengan bukti. | Masuk ke Persetujuan Owner. |
| A15 | Laporan operasional | Laporan → Okupansi dan Tunggakan; ganti periode; ekspor CSV & PDF. | Laporan pendapatan tidak tersedia untuk staff. CSV terbuka rapi di Excel. |
| A16 | Pencarian | Ketik nomor kamar, nama tenant, dan nomor invoice di kolom cari (tekan `/`). | Hasil hanya dari properti sendiri. Panah + Enter membuka halaman yang tepat. |
| A17 | Tampilan ponsel | Ulangi A2, A7, dan A11 di ponsel. | Semua bisa diselesaikan tanpa zoom. Foto bisa diambil dari kamera. |

## B. Owner

| No | Skenario | Langkah | Hasil yang diharapkan |
|---|---|---|---|
| B1 | Dashboard | Buka Dashboard, ganti filter properti. | Okupansi, tunggakan, approval menunggu, dan grafik pendapatan 6 bulan berubah sesuai properti. Cincin target memakai target bulanan properti. |
| B2 | Dashboard = laporan | Bandingkan pendapatan bulan ini dan okupansi di dashboard dengan Laporan. | Angkanya sama. |
| B3 | Persetujuan | Persetujuan → buka tiap jenis (harga, blacklist, batal invoice, hapus denda, diskon, refund) → setujui/tolak. | Efek langsung terjadi setelah disetujui (harga berubah di tanggal efektif, tenant di-blacklist, invoice batal, dst.). Badge menu berkurang. |
| B4 | Lampiran & riwayat | Buka lampiran bukti blacklist. Pindah ke tab Riwayat, filter tanggal. | Lampiran terbuka. Riwayat menampilkan keputusan beserta tanggalnya. |
| B5 | Tidak bisa menyetujui sendiri | Ajukan sesuatu, lalu coba menyetujuinya sendiri. | Ditolak. |
| B6 | Laporan pendapatan | Laporan → Pendapatan 12 bulan, per properti. Cocokkan satu bulan dengan rekap kas. | Komponen sewa, booking fee, listrik, air, denda, dan lainnya terpisah. Deposit tidak dihitung sebagai pendapatan. |
| B7 | Laporan tunggakan | Laporan → Tunggakan. | Kelompok umur 1–7, 8–30, 31–60, > 60 hari. Total sama dengan rekap. |
| B8 | Ekspor | Ekspor CSV dan PDF tiap laporan. | PDF berkop Antasena dan bisa dicetak. Ekspor tercatat di Audit Log. |
| B9 | Audit | Audit Log → cari aksi staff hari ini. | Semua perubahan staff tercatat dengan sebelum/sesudah. |

## C. Super Admin

| No | Skenario | Langkah | Hasil yang diharapkan |
|---|---|---|---|
| C1 | Pengguna | Undang staff baru, tugaskan ke 1 properti, atur izin. | Email undangan terkirim. Staff hanya melihat properti itu dan menu sesuai izin. |
| C2 | Nonaktifkan | Nonaktifkan staff yang sedang login. | Sesi staff berakhir pada permintaan berikutnya. |
| C3 | Properti & kamar | Tambah properti dan kamar, atur tarif listrik, air, denda, dan rekening. | Tersimpan. Invoice berikutnya memakai tarif baru. |
| C4 | Ubah harga | Ajukan perubahan harga tipe kamar. | Menunggu approval Owner. Berlaku di tanggal efektif. |
| C5 | Pembatalan langsung | Batalkan invoice / buat credit note. | Langsung berlaku tanpa approval, tercatat di audit. |

## D. Lintas peran (job otomatis)

Dicek keesokan harinya.

| No | Skenario | Hasil yang diharapkan |
|---|---|---|
| D1 | Tagihan bulanan | Invoice terbit H-N sebelum jatuh tempo, sesuai pengaturan properti. Yang lewat jatuh tempo menjadi Overdue dengan denda per hari. |
| D2 | Hold booking | Booking tanpa booking fee melewati batas hold → kamar kembali Available. |
| D3 | Snapshot okupansi | Laporan okupansi bulan lalu tetap sama walau status kamar hari ini berubah. |
| D4 | Perpanjangan | Kontrak lama berakhir → perpanjangan langsung Running tanpa check-out/in. |
| D5 | Pengingat WA | Penghuni menerima WhatsApp saat invoice terbit, H-1 jatuh tempo, dan saat Overdue (masing-masing sekali). |

## E. Penghuni (portal, Fase 2)

Dijalankan dengan 2–3 penghuni sungguhan di HP masing-masing.

| No | Skenario | Langkah | Hasil yang diharapkan |
|---|---|---|---|
| E1 | Login OTP | Pilih Penghuni → nomor WA → kode. Coba kode salah, kode lewat 5 menit, dan minta kode 4 kali. | Kode masuk lewat WA. Kode salah menunjukkan sisa percobaan. Kode kedaluwarsa ditolak. Permintaan ke-4 dalam 1 jam ditolak dengan waktu tunggu. |
| E2 | Nomor bukan penghuni | Masukkan nomor yang tidak terdaftar. | Pesan sama seperti nomor terdaftar, tetapi tidak ada WA yang masuk. |
| E3 | Beranda | Buka beranda. | Kamar, status tagihan, tagihan berikutnya, kontrak, dan pemberitahuan sesuai data penghuni itu saja. |
| E4 | Bayar | Tagihan → unggah bukti dari kamera HP. | Status Menunggu verifikasi. Staff properti menerima notifikasi (lonceng + push). |
| E5 | Verifikasi | Staff menolak, penghuni unggah ulang, staff menyetujui. | WA penolakan berisi alasan; WA diterima setelah disetujui; kuitansi PDF bisa diunduh dari portal. |
| E6 | Kontrak & perpanjangan | Unduh PDF kontrak, ajukan perpanjangan 6 bulan. | PDF sesuai kontrak. Staff menerima notifikasi dan panel kontrak menampilkan pengajuan. Pengajuan kedua ditolak. |
| E7 | Push | Aktifkan push di lonceng (Android, desktop, iPhone yang sudah memasang aplikasi). Minta staff menyetujui bukti. | Notifikasi muncul walau aplikasi tertutup; klik membuka halaman tagihan. |
| E8 | Batas akses | Coba buka `/dashboard` dari akun penghuni. Lakukan check-out penghuni lalu muat ulang portal. | Dialihkan ke portal. Setelah check-out, portal meminta login dan OTP tidak terkirim lagi. |

---

## Catatan temuan

| ID | Skenario | Peran | Prioritas | Langkah & hasil aktual | Penanggung jawab | Status |
|---|---|---|---|---|---|---|
| UAT-01 | | | | | | |
