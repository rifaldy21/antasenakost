-- AlterEnum
ALTER TYPE "ApprovalType" ADD VALUE 'BLACKLIST_BOOKING';

-- AlterTable
ALTER TABLE "contracts" ADD COLUMN     "booking_fee_method" "PaymentMethod",
ADD COLUMN     "booking_fee_proof_id" UUID;

-- AlterTable
ALTER TABLE "tenants" ADD COLUMN     "created_by_id" UUID,
ADD COLUMN     "property_id" UUID;

-- CreateIndex
CREATE INDEX "tenants_property_id_idx" ON "tenants"("property_id");

-- AddForeignKey
ALTER TABLE "tenants" ADD CONSTRAINT "tenants_property_id_fkey" FOREIGN KEY ("property_id") REFERENCES "properties"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Tenant lama: properti asal diambil dari kontrak terbarunya.
UPDATE "tenants" t SET "property_id" = r."property_id"
FROM (
  SELECT DISTINCT ON (c."tenant_id") c."tenant_id", rm."property_id"
  FROM "contracts" c JOIN "rooms" rm ON rm."id" = c."room_id"
  ORDER BY c."tenant_id", c."start_date" DESC
) r
WHERE r."tenant_id" = t."id" AND t."property_id" IS NULL;

-- BR-01 / S3-04: satu kamar tidak boleh punya dua kontrak aktif dengan periode tumpang tindih.
-- Periode setengah terbuka [start_date, end_date): kontrak baru boleh mulai di hari kontrak lama berakhir.
-- Dijaga database, sehingga dua staff yang menyimpan bersamaan tetap tidak bisa bentrok.
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "contracts" ADD CONSTRAINT "contracts_no_overlap"
  EXCLUDE USING gist (
    "room_id" WITH =,
    daterange("start_date", "end_date", '[)') WITH &&
  )
  WHERE ("status" IN ('PENDING_APPROVAL', 'HOLD', 'AWAITING_SIGNATURE', 'ACTIVE', 'RUNNING'));

ALTER TABLE "contracts" ADD CONSTRAINT "contracts_period_valid" CHECK ("end_date" > "start_date");
