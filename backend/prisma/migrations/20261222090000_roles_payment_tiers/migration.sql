-- Peran kustom (CRUD peran) dan persetujuan pembayaran bertingkat.

-- Jenis akses baru untuk peran kustom yang berlaku di semua properti.
ALTER TYPE "UserRole" ADD VALUE 'CUSTOM_GLOBAL';

CREATE TYPE "RoleScope" AS ENUM ('GLOBAL', 'PROPERTY');

CREATE TABLE "roles" (
    "id" UUID NOT NULL,
    "key" "UserRole",
    "name" TEXT NOT NULL,
    "description" TEXT,
    "scope" "RoleScope" NOT NULL,
    "permissions" TEXT[],
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "roles_key_key" ON "roles"("key");
CREATE UNIQUE INDEX "roles_name_key" ON "roles"("name");

-- Tiga peran bawaan. Izin Staff diambil dari batas izin Staff yang sudah diatur (bila ada).
INSERT INTO "roles" ("id", "key", "name", "description", "scope", "permissions", "updated_at") VALUES
  (gen_random_uuid(), 'SUPERADMIN', 'Super Admin', 'Mengatur properti, pengguna, hak akses, dan seluruh data.', 'GLOBAL',
   ARRAY['property.manage','room.create','room.status','room.price','tenant.create','tenant.blacklist','booking.create','checkin','payment.verify','payment.cancel','ticket.handle','approve','report.revenue','audit.view','users.manage'],
   CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'OWNER', 'Owner', 'Memantau kinerja bisnis dan menyetujui diskon, refund, blacklist, dan harga.', 'GLOBAL',
   ARRAY['room.price','tenant.blacklist','approve','report.revenue','audit.view'],
   CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'STAFF', 'Staff', 'Operasional harian di properti yang ditugaskan.', 'PROPERTY',
   COALESCE(
     (SELECT "permissions" FROM "staff_permission_ceiling" WHERE "id" = 1),
     ARRAY['room.status','room.create','tenant.create','tenant.blacklist.request','booking.create','checkin','payment.verify','payment.cancel.request','ticket.handle']
   ),
   CURRENT_TIMESTAMP);

-- Pengguna lama mendapat peran bawaan sesuai jenisnya.
ALTER TABLE "users" ADD COLUMN "role_id" UUID;
UPDATE "users" u SET "role_id" = r."id" FROM "roles" r WHERE r."key" = u."role";
ALTER TABLE "users" ALTER COLUMN "role_id" SET NOT NULL;
ALTER TABLE "users" ADD CONSTRAINT "users_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Batas izin Staff kini disimpan di peran Staff.
DROP TABLE "staff_permission_ceiling";

-- Kebijakan persetujuan pembayaran. Awalnya satu tingkat (Super Admin/Staff) = perilaku lama.
CREATE TABLE "payment_approval_policy" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "levels" JSONB NOT NULL,
    "distinct_approvers" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "payment_approval_policy_pkey" PRIMARY KEY ("id")
);
INSERT INTO "payment_approval_policy" ("id", "levels", "distinct_approvers", "updated_at")
SELECT 1,
  jsonb_build_array(jsonb_build_object(
    'name', 'Verifikasi bukti bayar',
    'roleIds', (SELECT jsonb_agg("id" ORDER BY "key") FROM "roles" WHERE "key" IN ('SUPERADMIN', 'STAFF')),
    'minAmount', 0
  )),
  true,
  CURRENT_TIMESTAMP;

CREATE TABLE "payment_approval_steps" (
    "id" UUID NOT NULL,
    "payment_id" UUID NOT NULL,
    "step" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "role_ids" UUID[],
    "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ,
    "note" TEXT,

    CONSTRAINT "payment_approval_steps_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "payment_approval_steps_payment_id_step_key" ON "payment_approval_steps"("payment_id", "step");
ALTER TABLE "payment_approval_steps" ADD CONSTRAINT "payment_approval_steps_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "payment_approval_steps" ADD CONSTRAINT "payment_approval_steps_decided_by_id_fkey" FOREIGN KEY ("decided_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
