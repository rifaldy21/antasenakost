# Panduan pengguna Antasena Smart Kost

Panduan singkat untuk Staff, Owner, dan Penghuni. Buka aplikasi di `app.antasena.id` dari laptop atau ponsel.

## Masuk

- Akun dibuat oleh Super Admin. Anda akan menerima email undangan untuk membuat password.
- Lupa password: klik **Lupa password** di halaman login. Tautan reset dikirim ke email.
- Setelah beberapa kali salah password, akun dikunci sementara. Tunggu, atau hubungi Super Admin.
- Kolom **Cari** di atas (tekan `/`) menemukan kamar, tenant, kontrak, dan invoice. Gunakan panah ↑↓ lalu Enter.

### Lonceng notifikasi
- Angka merah di ikon lonceng = notifikasi belum dibaca: bukti transfer masuk (staff), permintaan persetujuan baru (Owner), keputusan atas pengajuan Anda, dan pengajuan perpanjangan dari penghuni.
- Klik notifikasi untuk membuka halamannya. **Tandai semua dibaca** mengosongkan angka.
- **Aktifkan** di bagian bawah lonceng agar notifikasi muncul di HP/laptop walau aplikasi tidak dibuka (push). Lakukan di setiap perangkat. Di iPhone, pasang aplikasi ke layar utama dulu.
- Saat **Keluar**, push di perangkat itu otomatis dimatikan.

---

## Staff

Staff hanya melihat properti yang ditugaskan. Menu yang tampil mengikuti izin dari Super Admin.

### Mulai hari: Tugas hari ini
Halaman pertama setelah login berisi:
- check-in dan check-out yang dijadwalkan hari ini (dan yang terlewat),
- bukti transfer yang menunggu verifikasi,
- booking yang belum selesai (booking fee atau kontrak belum ditandatangani),
- kamar berstatus Cleaning atau Maintenance.

Angka di samping menu (Booking, Check-in, Tagihan) menunjukkan pekerjaan yang menunggu.

### Penghuni baru
1. **Tenant → Daftar baru.** Isi data, foto KTP, selfie, dan kontak darurat.
2. **Booking & Kontrak → Booking.** Pilih kamar Available dan tanggal mulai. Kamar ditahan sementara.
3. Catat **booking fee** saat dibayar. Bila tidak dibayar sampai batas waktu, booking batal otomatis.
4. **Buat kontrak**, unduh PDF, minta tenant menandatangani, lalu **unggah kontrak bertanda tangan**. Invoice pertama (sewa + deposit) terbit.
5. Setelah invoice pertama lunas: **Check-in**. Isi checklist kondisi kamar dan ambil minimal 3 foto. Kamar menjadi Occupied.

### Tagihan & pembayaran
- Invoice bulanan terbit otomatis. Yang lewat jatuh tempo menjadi **Overdue** dan dendanya bertambah tiap hari.
- **Bukti transfer:** cocokkan nominal dan rekening dengan mutasi bank, lalu **Setujui** atau **Tolak** dengan alasan.
- **Tunai:** catat pembayaran. Boleh sebagian, dan kuitansi terbit setelah lunas.
- **Meter listrik** (kamar Postpaid): catat angka meter tiap bulan. Angka tidak boleh lebih kecil dari bulan lalu.
- **Batal invoice, hapus denda, diskon:** ajukan dari invoice. Permintaan menunggu persetujuan Owner.

### Check-out
1. **Check-in / Check-out → pilih jadwal check-out.**
2. Isi checklist dan catat kerusakan beserta biayanya.
3. Periksa perhitungan: **refund = deposit − kerusakan − tunggakan**.
4. Konfirmasi. Kamar menjadi Cleaning. Bila refund perlu persetujuan, tunggu Owner, lalu catat **Refund dibayar** setelah transfer.
5. Unduh berita acara PDF untuk arsip.

### Perpanjangan
Di panel **kontrak akan habis**, klik **Perpanjang**, pilih durasi, unduh kontrak baru, dan unggah setelah ditandatangani. Deposit tidak ditagih lagi dan tenant tidak perlu check-out.

Penghuni juga bisa mengajukan perpanjangan dari portal. Anda akan menerima notifikasi, dan panel kontrak menampilkan durasi yang diminta beserta catatannya.

### Status kamar
Setelah kamar dibersihkan atau diperbaiki, ubah statusnya ke **Available** di menu Kamar.

---

## Owner

### Dashboard
- **Okupansi**: kamar Occupied dibanding total kamar.
- **Pendapatan 6 bulan**: dari invoice yang sudah dibayar, per bulan pembayaran. Cincin menunjukkan pencapaian target bulan ini.
- **Persetujuan menunggu** dan **tunggakan terbesar**: klik untuk membuka detailnya.
- Pilih properti di bagian atas untuk melihat satu properti saja.

### Persetujuan
- Tab **Menunggu**: buka permintaan, periksa alasan dan lampiran, lalu **Setujui** atau **Tolak** (alasan wajib saat menolak).
- Yang disetujui langsung dijalankan sistem: harga berubah di tanggal efektif, tenant di-blacklist, invoice batal, denda dihapus, diskon diterapkan, atau refund dicairkan.
- Tab **Riwayat**: keputusan sebelumnya, bisa difilter jenis dan tanggal.
- Anda tidak bisa menyetujui permintaan yang Anda ajukan sendiri.

### Laporan
- **Pendapatan**: per komponen (sewa, booking fee, listrik, air, denda, lainnya) per bulan dan per properti. Deposit tidak termasuk karena akan dikembalikan.
- **Okupansi**: per bulan. Bulan lalu memakai catatan akhir bulan, bulan ini memakai kondisi saat ini.
- **Tunggakan**: invoice belum dibayar, dikelompokkan per umur (1–7, 8–30, 31–60, > 60 hari).
- Pilih periode (3/6/12 bulan atau bulan tertentu) dan properti, lalu **Ekspor Excel** (CSV) atau **Cetak / PDF**.

### Audit Log
Semua perubahan data tercatat: siapa, kapan, dan nilai sebelum/sesudahnya.

---

## Penghuni (portal)

Bagikan panduan singkat ini ke penghuni saat check-in.

### Masuk
1. Buka `app.antasena.id`, pilih **Penghuni**.
2. Masukkan nomor WhatsApp yang tercatat di kontrak, lalu **Kirim kode**.
3. Masukkan 6 angka kode dari WhatsApp (berlaku 5 menit). Kode bisa diminta ulang maksimal 3 kali per jam.

Portal bisa dipakai selama kontrak aktif. Setelah check-out, akses berakhir.

### Membayar tagihan
1. **Tagihan** → pilih tagihan yang belum dibayar. Rinciannya terlihat per komponen (sewa, listrik, air, denda).
2. Transfer sesuai **total** ke rekening yang tertera.
3. Unggah foto atau PDF bukti transfer, lalu **Kirim bukti bayar**. Status menjadi *Menunggu verifikasi*; pengelola memeriksa paling lama 1×24 jam.
4. Setelah disetujui, Anda menerima WhatsApp dan **kuitansi** bisa diunduh. Bila ditolak, alasannya tampil dan bukti bisa diunggah ulang.

Pengingat dikirim lewat WhatsApp saat tagihan terbit, sehari sebelum jatuh tempo, dan bila terlambat.

### Kontrak
**Kontrak** menampilkan detail sewa, tata tertib, dan fasilitas kamar. **Unduh kontrak (PDF)** untuk salinan. **Ajukan perpanjangan**: pilih durasi dan kirim; pengelola akan menghubungi untuk kontrak baru.

---

## Bantuan

Bila menemukan masalah, catat: halaman, langkah yang dilakukan, apa yang terjadi, dan screenshot. Kirim ke PJ dukungan (lihat runbook go-live).
