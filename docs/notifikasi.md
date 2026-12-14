# Notifikasi: WhatsApp, Web Push, dan in-app

Dokumen ini untuk mendaftarkan template WhatsApp ke penyedia (Q-10) dan menyiapkan notifikasi di production. Detail teknis ada di [api-conventions.md](api-conventions.md) bagian 8g.

## 1. Template WhatsApp yang perlu didaftarkan

WhatsApp Business API hanya mengizinkan pesan pertama ke pelanggan memakai template yang sudah disetujui Meta. Daftarkan template di bawah ini lewat penyedia yang dipilih (Q-10). Kategori **Utility**, kecuali OTP yang berkategori **Authentication**. Bahasa: Indonesia.

Nama template dan urutan parameter harus sama persis dengan `backend/src/notifications/templates.ts`. Teks di bawah boleh disesuaikan saat pendaftaran, asalkan parameternya tetap.

| Nama | Kapan dikirim | Parameter (urut) | Contoh teks |
|---|---|---|---|
| `otp` | Penghuni minta kode masuk portal | `code` | Kode masuk Antasena Smart Kost: {{1}}. Berlaku 5 menit. Jangan berikan kode ini kepada siapa pun, termasuk pengelola. |
| `invoice_issued` | Invoice bulanan terbit (H-N sebelum jatuh tempo) | `name`, `number`, `period`, `total`, `dueDate`, `link` | Halo {{1}}, tagihan {{3}} ({{2}}) sebesar {{4}} sudah terbit dan jatuh tempo {{5}}. Lihat rincian dan unggah bukti transfer di {{6}} |
| `invoice_due_tomorrow` | H-1 jatuh tempo, invoice belum dibayar | `name`, `number`, `total`, `dueDate`, `link` | Halo {{1}}, tagihan {{2}} sebesar {{3}} jatuh tempo besok ({{4}}). Abaikan pesan ini bila sudah membayar. {{5}} |
| `invoice_overdue` | Invoice menjadi Overdue | `name`, `number`, `total`, `dueDate`, `link` | Halo {{1}}, tagihan {{2}} sebesar {{3}} sudah lewat jatuh tempo {{4}}. Denda keterlambatan dihitung per hari sampai lunas. {{5}} |
| `payment_approved` | Bukti transfer disetujui / pembayaran tunai dicatat | `name`, `number`, `total`, `link` | Terima kasih {{1}}, pembayaran {{2}} sebesar {{3}} sudah kami terima. Kuitansi bisa diunduh di {{4}} |
| `payment_rejected` | Bukti transfer ditolak | `name`, `number`, `reason`, `link` | Halo {{1}}, bukti transfer untuk {{2}} belum bisa kami terima: {{3}}. Silakan unggah ulang di {{4}} |
| `ticket_update` | Status laporan kerusakan berubah (ditangani, menunggu sparepart, selesai, dibuka lagi) | `name`, `number`, `status`, `link` | Halo {{1}}, keluhan {{2}} sekarang berstatus {{3}}. {{4}} |
| `ticket_sla_breached` | Keluhan aktif melewati batas SLA (dikirim ke PIC properti, Owner, dan petugas) | `number`, `priority`, `room`, `status`, `link` | Eskalasi: keluhan {{1}} ({{2}}) di kamar {{3}} melewati batas waktu respons dan masih berstatus {{4}}. Mohon segera ditindaklanjuti: {{5}} |

Nominal dikirim sudah berformat (`Rp 1.500.000`), tanggal `DD-MM-YYYY`, dan tautan berupa URL lengkap ke portal (`APP_URL`).

## 2. Siapa menerima apa

| Peristiwa | Penerima | In-app | Push | WhatsApp |
|---|---|:-:|:-:|:-:|
| Invoice terbit | Penghuni | ✓ | ✓ | ✓ |
| H-1 jatuh tempo | Penghuni | ✓ | ✓ | ✓ |
| Invoice menjadi Overdue | Penghuni | ✓ | ✓ | ✓ |
| Bukti disetujui / ditolak, pembayaran tunai | Penghuni | ✓ | ✓ | ✓ |
| Bukti transfer masuk | Staff dengan izin verifikasi bayar di properti itu | ✓ | ✓ | |
| Permintaan approval baru | Owner (dan Super Admin bila Q-04 mengizinkan) | ✓ | ✓ | |
| Keputusan approval | Pengaju | ✓ | ✓ | |
| Penghuni mengajukan perpanjangan | Staff dengan izin booking di properti itu | ✓ | ✓ | |
| Laporan kerusakan baru (judul diawali "DARURAT" untuk prioritas Emergency) | Staff dengan izin keluhan di properti itu | ✓ | ✓ | |
| Keluhan ditugaskan | Petugas yang ditunjuk | ✓ | ✓ | |
| Status keluhan berubah | Penghuni pelapor | ✓ | ✓ | ✓ |
| Catatan baru dari pengelola (tanpa perubahan status) | Penghuni pelapor | ✓ | ✓ | |
| Penghuni memberi nilai / membuka kembali | Petugas (bila belum ada petugas: staff dengan izin keluhan) | ✓ | ✓ | |
| Keluhan melewati SLA (Emergency 4 jam, High 24, Medium 48, Low 72) | PIC properti, semua Owner, dan petugas | ✓ | ✓ | ✓ |
| Keluhan ditutup otomatis (`TICKET_AUTO_CLOSE_DAYS` hari setelah selesai tanpa nilai) | Penghuni pelapor | ✓ | | |

Belum dibuat (setelah Fase 2): pengingat kontrak habis ≤ 30 hari dan hold booking hampir habis.

Push hanya terkirim ke perangkat yang sudah mengaktifkannya dari lonceng notifikasi. Di iPhone, push hanya berfungsi bila aplikasi sudah dipasang ke layar utama (iOS 16.4+).

## 3. Pengiriman & percobaan ulang

- Pesan WhatsApp dan push masuk antrean (tabel `notifications`) di transaksi yang sama dengan peristiwanya, lalu dikirim job tiap menit.
- Bila penyedia gagal, pesan dicoba lagi setelah 1, 5, 15, dan 60 menit. Setelah 5 kali gagal, pesan berhenti dicoba dan alasannya tersimpan di kolom `error`.
- Pengingat terjadwal (terbit, H-1, Overdue) hanya terkirim sekali per invoice walau job berjalan ulang.
- Kode OTP dikirim langsung, tidak lewat antrean. Bila gagal, penghuni melihat pesan untuk mencoba lagi. Kode tidak pernah disimpan dalam bentuk asli.

Pantau pesan yang gagal permanen:

```sql
SELECT created_at, channel, template, recipient, attempts, error
FROM notifications
WHERE sent_at IS NULL AND channel IN ('WHATSAPP', 'PUSH') AND next_attempt_at IS NULL
ORDER BY created_at DESC LIMIT 50;
```

## 4. Konfigurasi production

| Variabel | Isi |
|---|---|
| `WA_PROVIDER` | `http` setelah penyedia dipilih. `log` hanya menulis pesan ke log (development). |
| `WA_API_URL`, `WA_API_TOKEN` | Endpoint dan token penyedia. Adapter `http` mengirim `POST {to: "628…", template, params, text}` dengan header `Authorization: Bearer`. Bila format penyedia berbeda, tambahkan adapter baru di `backend/src/notifications/wa-provider.ts`. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Buat sekali dengan `npx web-push generate-vapid-keys` dan simpan di password manager. Mengganti kunci membuat semua langganan push lama tidak berlaku. |
| `VAPID_SUBJECT` | `mailto:` alamat yang bisa dihubungi layanan push. |
| `APP_URL` | URL frontend, dipakai di tautan pesan WhatsApp. |

Antrean memakai PostgreSQL, bukan Redis, jadi tidak perlu infrastruktur tambahan. Syaratnya backend tetap berjalan sebagai **satu instance** (lihat runbook go-live).
