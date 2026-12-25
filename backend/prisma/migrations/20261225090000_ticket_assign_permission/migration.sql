-- Izin baru `ticket.assign` (Tugaskan & lihat semua keluhan).
-- Penangan keluhan tanpa izin ini (mis. teknisi) hanya melihat keluhan yang ditugaskan kepadanya.

-- Super Admin & batas izin peran Staff bawaan memuat izin baru.
UPDATE "roles"
SET "permissions" = array_append("permissions", 'ticket.assign'), "updated_at" = CURRENT_TIMESTAMP
WHERE "key" IN ('SUPERADMIN', 'STAFF')
  AND NOT ('ticket.assign' = ANY("permissions"));

-- Staff operasional (punya izin keluhan dan booking) tetap bisa menugaskan dan melihat semua keluhan
-- seperti sebelumnya. Penugasan khusus keluhan/teknisi tidak diberi: menjadi "tugas saya saja".
UPDATE "staff_assignments"
SET "permissions" = array_append("permissions", 'ticket.assign'), "updated_at" = CURRENT_TIMESTAMP
WHERE 'ticket.handle' = ANY("permissions")
  AND 'booking.create' = ANY("permissions")
  AND NOT ('ticket.assign' = ANY("permissions"));
