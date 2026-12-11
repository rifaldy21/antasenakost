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

## 6. Autentikasi & otorisasi (diterapkan mulai Sprint 1)
- Token sesi disimpan backend di **cookie httpOnly**; frontend memanggil dengan `credentials: 'include'` (sudah diatur di `lib/api/client.ts`).
- Setiap endpoint data operasional memakai guard izin per properti (S1-02). Endpoint baru tanpa guard tidak boleh di-merge.
- Endpoint `/files/*` saat ini belum dilindungi dan hanya boleh dipakai di development sampai S1-01 selesai.

## 7. File
1. `POST /files/presign` `{ purpose, fileName, contentType, size }` → `{ fileId, url, fields, expiresAt }`
2. Klien `POST` multipart ke `url` dengan semua `fields`, lalu field `file` paling akhir. Storage menolak tipe/ukuran yang tidak sesuai.
3. `POST /files/:id/confirm` → server memastikan objek ada.
4. Simpan `fileId` di entitas terkait (mis. `ktpPhotoId`). Tampilkan lewat `GET /files/:id/url` (berlaku 5 menit).

Aturan tipe dan ukuran per `purpose` ada di `backend/src/files/file-rules.ts`. Di frontend cukup memakai `uploadFile()` atau komponen `<FileUpload>`.

## 8. Audit
Setiap endpoint yang mengubah data penting (daftar di FR-M11-02) wajib mencatat audit log dengan nilai sebelum dan sesudah. Layanan audit dibangun di S1-06.

## 9. Alur kerja kontrak API
1. Backend menambah atau mengubah endpoint beserta dekorator Swagger (`@ApiProperty`, `@ApiOkResponse`).
2. `cd backend && npm run openapi:export` → commit `backend/openapi.json`.
3. Di root: `npm run api:types` → commit `lib/api/schema.d.ts`.
4. CI gagal bila salah satu file tersebut tidak sinkron dengan kode.
