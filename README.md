# Antasena Tropical — Sistem Smart Kost (Mockup Modul Utama)

Mockup siap deploy untuk 9 Modul Utama, dibangun dengan stack yang direkomendasikan di proposal teknis:
**Next.js 14 (App Router) + React 18 + TypeScript**, berbentuk **PWA** (bisa dipasang di HP, tablet, dan laptop).

Data masih berupa data contoh di `lib/data.ts`. Perubahan kamar & tipe kamar disimpan sementara di browser (`lib/room-store.ts`) sampai halaman dimuat ulang. Foto contoh ada di `assets/img-kost/`. Tahap berikutnya, data ini diganti dengan panggilan ke REST API (NestJS + PostgreSQL).

## Halaman

| URL | Modul | Yang bisa dicoba |
| --- | --- | --- |
| `/login` | M1 Login | Latar foto kost berganti otomatis, pilih Pengelola/Penghuni (mockup: langsung masuk) |
| `/dashboard` | M8 Dashboard | Okupansi, target pendapatan, tunggakan, agenda |
| `/properti` | M2 Property | Data properti dan pengaturan default |
| `/properti/BGR/ubah` | M2 Property | Tipe kamar: tambah/ubah tipe, distribusi kamar per tipe, pindahkan kamar antar tipe |
| `/kamar` | M3 Room | Denah per lantai, foto & fasilitas kamar, ubah status dengan alasan wajib |
| `/kamar/atur` | M3 Room | Pengaturan kamar: daftar foto & fasilitas per kamar, filter kamar yang belum lengkap |
| `/kamar/BGR-305/ubah` | M3 Room | Atur foto (urutan, sampul), fasilitas, tipe, luas, meter listrik + pratinjau calon penghuni |
| `/tenant` | M4 Tenant | Cari & filter, detail, pendaftaran dengan kamera HP, peringatan NIK blacklist (coba NIK berakhiran 4471) |
| `/booking` | M5 Booking | Formulir 4 langkah, pilih kamar dengan foto & detail fasilitas, ringkasan kontrak terhitung otomatis, approval diskon |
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

Butuh Node.js 18.17 atau lebih baru.

```bash
npm install
npm run dev          # http://localhost:3000
```

Build produksi:

```bash
npm run build
npm start            # http://localhost:3000
```

Service worker (offline & pasang aplikasi) hanya aktif di build produksi.

## Deploy

### Opsi A — Vercel (paling cepat)
1. Unggah folder ini ke repository GitHub/GitLab.
2. Di vercel.com pilih **Add New → Project**, impor repository, klik **Deploy** (pengaturan default Next.js sudah cukup).
3. Aplikasi langsung tersedia di HTTPS, sehingga bisa dipasang sebagai PWA.

### Opsi B — Docker (server sendiri / cloud region Jakarta)
```bash
docker build -t antasena-smart-kost .
docker run -d -p 3000:3000 --name antasena antasena-smart-kost
```
Pasang reverse proxy (Nginx/Caddy) dengan sertifikat SSL di depannya, misalnya `app.antasena.id`. **PWA wajib HTTPS** agar bisa dipasang.

## Memasang sebagai aplikasi
- **Android (Chrome):** buka situs → banner “Pasang aplikasi” atau menu ⋮ → *Install app*.
- **iPhone (Safari):** tombol Bagikan → *Add to Home Screen*.
- **Laptop (Chrome/Edge):** ikon pasang di kolom alamat.

## Struktur
```
app/                 halaman (App Router)
  (app)/             halaman setelah login, memakai sidebar + navigasi bawah HP
  login/  offline/
components/          Sidebar, navigasi bawah, badge status, registrasi service worker
lib/data.ts          data contoh (ganti dengan API)
lib/format.ts        format Rupiah
public/              manifest PWA, service worker, ikon, logo
Dockerfile           build multi-stage, output standalone
```

## Langkah menuju sistem produksi
1. Bangun backend NestJS + PostgreSQL sesuai proposal, lalu ganti impor `lib/data.ts` dengan `fetch` ke API.
2. Tambah autentikasi JWT dan pembatasan akses per peran & properti.
3. Pindahkan logika denda, refund, dan cek bentrok booking ke server (di mockup dihitung di browser).
4. Aktifkan Web Push (kunci VAPID) untuk notifikasi staff dan owner.
