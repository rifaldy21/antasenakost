-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "InvoiceLineType" ADD VALUE 'LATE_FEE_WAIVER';
ALTER TYPE "InvoiceLineType" ADD VALUE 'CREDIT_NOTE';

-- AlterTable
ALTER TABLE "credit_notes" ADD COLUMN     "applied_at" TIMESTAMPTZ,
ADD COLUMN     "applied_invoice_id" UUID;

-- AlterTable
ALTER TABLE "invoices" ADD COLUMN     "late_days" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "late_fee_waived" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "created_by_id" UUID;

-- CreateIndex
CREATE INDEX "credit_notes_invoice_id_idx" ON "credit_notes"("invoice_id");

-- CreateIndex
CREATE INDEX "credit_notes_applied_invoice_id_idx" ON "credit_notes"("applied_invoice_id");

-- CreateIndex
CREATE INDEX "payments_invoice_id_idx" ON "payments"("invoice_id");

-- AddForeignKey
ALTER TABLE "credit_notes" ADD CONSTRAINT "credit_notes_applied_invoice_id_fkey" FOREIGN KEY ("applied_invoice_id") REFERENCES "invoices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- S4-04: paling banyak satu bukti transfer menunggu verifikasi per invoice.
CREATE UNIQUE INDEX "payments_one_pending" ON "payments"("invoice_id") WHERE "status" = 'PENDING';

-- S4-02: meter tidak boleh mundur.
ALTER TABLE "meter_readings" ADD CONSTRAINT "meter_readings_not_backwards" CHECK ("end_kwh" >= "start_kwh");
