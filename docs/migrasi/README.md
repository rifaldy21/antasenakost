# Migrasi data go-live

Data lama dari pengelola dimasukkan lewat 5 file CSV. Script impor memeriksa semuanya dulu, lalu menulis ke database dalam satu transaksi (semua masuk, atau tidak sama sekali).

- `template/`: file kosong (hanya baris judul) untuk diisi pengelola.
- `contoh/`: contoh isian lengkap untuk satu properti (DPK).

## Cara mengisi

Buka file di Excel lalu simpan sebagai **CSV UTF-8 (dipisah titik koma)**. Pemisah koma juga diterima. Baris judul jangan diubah.

| File | Isi | Catatan kolom |
|---|---|---|
| `properti.csv` | Properti baru | `kode` 3 huruf (unik). `jumlah_lantai` 1–50. `target_bulanan` dipakai cincin target di dashboard. |
| `kamar.csv` | Semua kamar | `nomor` 3–4 digit (boleh + 1 huruf). `lantai` ≤ jumlah lantai properti. `tipe` dibuat otomatis bila belum ada. `meter`: `TOKEN`, `POSTPAID`, atau `INCLUDED`. `status`: `AVAILABLE`, `MAINTENANCE`, atau `CLEANING`; kamar yang punya kontrak otomatis menjadi `OCCUPIED`. `fasilitas` dipisah koma. |
| `tenant.csv` | Penghuni aktif | `nik` 16 digit, `no_hp` format 08… (10–14 digit), keduanya unik. NIK disimpan terenkripsi. **`no_hp` harus nomor WhatsApp penghuni**: dipakai untuk login portal (OTP) dan pengingat tagihan. |
| `kontrak.csv` | Kontrak yang sedang berjalan | `mulai` DD-MM-YYYY (juga DD/MM/YYYY atau YYYY-MM-DD). `durasi_bulan` 1–36. `tanggal_jatuh_tempo` 1–28. `deposit` = deposit yang sudah dipegang. `denda_per_hari` kosong = ikut pengaturan properti. |
| `tunggakan.csv` | Saldo tunggakan per bulan | `periode` YYYY-MM, `jatuh_tempo` tanggal, `jumlah` rupiah tanpa titik. Satu baris per kontrak per periode. |

Angka boleh ditulis `1.500.000`, `1500000`, atau `Rp 1.500.000`.

## Aturan validasi penting

- Kontrak yang **belum mulai** ditolak. Masukkan lewat menu Booking setelah go-live.
- Kontrak yang **sudah berakhir** ditolak karena tidak perlu dimigrasi.
- Periode kontrak di kamar yang sama tidak boleh bentrok.
- NIK, no. HP, kode properti, dan nomor kamar tidak boleh dobel, baik di file maupun dengan data yang sudah ada di sistem.
- Tunggakan harus menunjuk kontrak yang ada di `kontrak.csv`.

Setiap kesalahan dilaporkan dengan nama file dan nomor baris Excel-nya.

## Menjalankan

```bash
cd backend
# 1. Dry-run: validasi saja, tidak menulis apa pun
npm run data:import -- --dir ../docs/migrasi/contoh
# 2. Bila lolos, tulis ke database
npm run data:import -- --dir <folder CSV> --commit
```

Pada production, jalankan dengan `DATABASE_URL` production setelah **backup database** (lihat [runbook go-live](../go-live-runbook.md)).

## Apa yang dibuat

- Properti beserta pengaturannya, tipe kamar, kamar, tenant (status `ACTIVE`), dan kontrak `RUNNING` (kamar `OCCUPIED`).
- Siklus tagihan yang sudah lewat jatuh tempo dianggap **sudah dibayar sebelum sistem**: dibuat sebagai invoice `CANCELLED` dengan catatan itu, supaya job tagihan harian tidak menerbitkannya lagi. Siklus berikutnya ditagih normal oleh job harian.
- Tiap baris tunggakan menjadi invoice `INV-…-MIG` (status `OVERDUE` bila jatuh tempo sudah lewat, selain itu `UNPAID`) dengan satu baris "lainnya" sebesar jumlahnya.
- Satu catatan audit "Impor data migrasi" berisi ringkasan jumlah data.

## Perhatian

- **Denda tunggakan** dihitung job harian mulai dari `jatuh_tempo` yang diisi, sesuai `denda_per_hari` kontrak. Bila pengelola tidak ingin denda atas tunggakan lama, isi `jatuh_tempo` dengan tanggal go-live, atau hapus dendanya lewat menu Tagihan (perlu approval untuk staff).
- Tunggakan yang **sudah termasuk denda** sebaiknya ditulis sebagai satu jumlah. Jangan ditambah denda lagi.
- Setelah impor, cocokkan di aplikasi: jumlah kamar per status (`/kamar`), daftar tenant aktif, dan total tunggakan di `/laporan?r=aging` dengan rekap pengelola.
