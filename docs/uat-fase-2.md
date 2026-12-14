# Skenario UAT Fase 2: portal penghuni, keluhan & mode offline

Dijalankan di staging setelah UAT Fase 1 lulus, dengan **3–5 penghuni pilot** (HP masing-masing, campuran Android dan iPhone), 2 staff, dan Owner. Skenario portal dasar (login OTP, bayar, kontrak, push) ada di [uat-fase-1.md](uat-fase-1.md) bagian E; jalankan juga untuk penghuni pilot.

Prioritas temuan dan kriteria selesai sama dengan Fase 1: **tidak ada temuan Kritis atau Tinggi yang masih terbuka.**

Akun staging (data seed): Staff `budi@antasena.id` (Bogor), `andi@antasena.id` (teknisi Bogor & Ciledug), `lia@antasena.id` (Ciledug), Owner `rina@antasena.id`. Penghuni contoh: John `081200004410` (Bogor 101).

---

## F. Keluhan (penghuni → staff → penghuni)

| No | Skenario | Langkah | Hasil yang diharapkan |
|---|---|---|---|
| F1 | Lapor dengan foto & video | Penghuni: **Lapor kerusakan** → kategori Air → pilih contoh judul → detail → urgensi Tinggi → lampirkan 1 foto dan 1 video pendek (< 50 MB) → **Kirim**. | Laporan muncul di "Laporan saya" berstatus Baru dengan target respons 24 jam. Staff Bogor yang menangani keluhan menerima notifikasi (lonceng + push); staff Ciledug tidak. |
| F2 | Validasi | Kirim laporan dengan detail < 10 karakter; lampirkan video > 50 MB atau file PDF. | Ditolak dengan pesan jelas; laporan tidak terkirim. |
| F3 | Belum check-in | Login sebagai penghuni yang kontraknya sudah ditandatangani tetapi belum check-in. | Form laporan tidak tampil; ada keterangan bisa melapor setelah check-in. |
| F4 | Daftar & KPI staff | Staff: **Keluhan penghuni**. | KPI (Baru, Sedang dikerjakan, Darurat · SLA terlewat, Kepuasan) dan jumlah di tab sesuai daftar. Darurat dan Tinggi di urutan atas. Badge menu Keluhan = jumlah Baru. |
| F5 | Penugasan | Pilih laporan F1 → Petugas: Andi, isi catatan "Teknisi datang 16.00". Coba juga lewat API menugaskan staff Ciledug. | Status Baru → Diproses; Andi menerima notifikasi tugas. Penghuni melihat catatan di timeline dan menerima WhatsApp perubahan status. Petugas dari properti lain ditolak (BR-20). |
| F6 | Lampiran | Staff membuka Foto 1 dan Video 2 dari detail laporan. | File terbuka di tab baru. Staff Ciledug tidak bisa membuka laporan Bogor. |
| F7 | Selesai & nilai | Staff: **Tandai selesai**. Penghuni: beri 4 bintang + komentar. | Status Ditutup, nilai tampil di daftar staff dan KPI Kepuasan berubah. Laporan yang sudah ditutup tidak bisa diubah staff. |
| F8 | Masih bermasalah | Ulangi F1, staff tandai selesai, penghuni pilih **Masih bermasalah** + alasan. | Status kembali Diproses, batas SLA dihitung ulang, petugas menerima notifikasi. |
| F9 | Tutup otomatis | Laporan Selesai tanpa respons penghuni selama `TICKET_AUTO_CLOSE_DAYS` hari (staging: ubah `resolved_at` lewat SQL atau tunggu). | Status Ditutup otomatis dengan catatan "Sistem" di timeline; penghuni menerima pemberitahuan. |
| F10 | SLA terlewat | Buat laporan Darurat, jangan ditangani > 4 jam (staging: ubah `sla_due_at` ke masa lalu). | Penanda SLA merah di daftar, detail, dan dashboard. Dalam ≤ 10 menit PIC properti, Owner, dan petugas menerima notifikasi eskalasi (push + WhatsApp bila no. HP terisi), sekali saja. |
| F11 | Jadikan Maintenance | Dari detail laporan kamar Occupied: **Jadikan kamar Maintenance** + keterangan. | Kamar menjadi Maintenance; riwayat status kamar berisi "Tiket TK-…: judul — keterangan". Tombol tidak tampil untuk Owner atau bila kamar sudah Maintenance. |
| F12 | Owner mode lihat | Owner membuka Keluhan dan Dashboard. | Bisa melihat semua properti dan ringkasan keluhan; tidak ada tombol mengubah. |
| F13 | Riwayat tenant | Staff: Tenant → pilih penghuni pilot → **Riwayat**. | Timeline berisi kontrak, check-in, pembayaran, dan keluhan, terbaru di atas; setiap baris membuka halaman terkait. |

## G. Check-in/out saat sinyal lemah (S8-05)

Pakai HP staff dengan aplikasi terpasang (PWA), Chrome Android dan Safari iPhone. Siapkan 2 kontrak yang siap check-in dan 1 yang siap check-out.

| No | Skenario | Langkah | Hasil yang diharapkan |
|---|---|---|---|
| G1 | Mode pesawat | Buka halaman Check-in kontrak A saat online. Aktifkan mode pesawat. Isi checklist, ambil 3 foto, **Selesaikan check-in**. | Muncul "Tersimpan di perangkat — menunggu sinkron" dan bilah kuning "1 data check-in/out menunggu sinkron". Tidak ada pesan error. |
| G2 | Kembali online | Matikan mode pesawat dengan aplikasi tetap terbuka. | Dalam ≤ 1 menit data terkirim: bilah hilang, panel menampilkan "Check-in selesai", kamar Occupied, berita acara PDF berisi 3 foto. |
| G3 | Aplikasi ditutup | Ulangi G1 untuk kontrak B, tutup aplikasi, nyalakan sinyal, buka aplikasi lagi. | Data terkirim otomatis setelah aplikasi dibuka (Android Chrome bisa lebih cepat lewat Background Sync). |
| G4 | Sinyal putus di tengah unggah | Check-out dengan 5 foto; matikan Wi-Fi/data saat "Mengunggah foto 2/5…". Nyalakan lagi. | Kiriman lanjut dari foto yang belum terunggah; hanya **satu** check-out tercatat (cek Audit Log), refund/tunggakan dihitung sekali. |
| G5 | Kirim ulang manual | Saat bilah sinkron tampil dan online, tekan **Sinkronkan** berkali-kali. | Tetap satu inspeksi per kontrak. |
| G6 | Ditolak server | Offline, check-in kontrak yang invoice pertamanya belum lunas; lalu online. | Bilah menampilkan "gagal tersimpan" dengan alasan dari server. **Detail → Hapus** menghapus data dari perangkat setelah konfirmasi. |
| G7 | Sesi habis | Offline lebih dari 8 jam (atau logout di perangkat lain), lalu online. | Bilah meminta masuk kembali; setelah login, data terkirim tanpa diisi ulang. |

## H. Rilis ke semua penghuni

| No | Langkah | Selesai bila |
|---|---|---|
| H1 | Semua temuan Kritis/Tinggi dari F, G, dan bagian E Fase 1 ditutup. | Tabel temuan bersih. |
| H2 | Template WhatsApp `ticket_update` dan `ticket_sla_breached` disetujui penyedia ([notifikasi.md](notifikasi.md)). | Status template "Approved". |
| H3 | Pengumuman dan panduan pasang aplikasi dikirim ([pengumuman-portal-penghuni.md](pengumuman-portal-penghuni.md)). | Terkirim ke grup/WA semua penghuni aktif. |
| H4 | Pantau 1 minggu: OTP gagal, laporan tanpa respons, notifikasi gagal permanen (query di notifikasi.md). | Tidak ada pola gagal yang belum ditangani. |

---

## Catatan temuan

| ID | Skenario | Peran / perangkat | Prioritas | Langkah & hasil aktual | Penanggung jawab | Status |
|---|---|---|---|---|---|---|
| UAT2-01 | | | | | | |
