-- CreateEnum
CREATE TYPE "InvoiceKind" AS ENUM ('REGULAR', 'SHORTFALL');

-- AlterEnum
ALTER TYPE "PaymentMethod" ADD VALUE 'DEPOSIT';

-- DropIndex
DROP INDEX "invoices_contract_id_period_key";

-- AlterTable
ALTER TABLE "deposit_settlements" ADD COLUMN     "created_by_id" UUID,
ADD COLUMN     "credit_total" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "paid_by_id" UUID,
ADD COLUMN     "refund_method" "PaymentMethod";

-- AlterTable
ALTER TABLE "inspections" ADD COLUMN     "note" TEXT;

-- AlterTable
ALTER TABLE "invoices" ADD COLUMN     "kind" "InvoiceKind" NOT NULL DEFAULT 'REGULAR';

-- CreateIndex
CREATE UNIQUE INDEX "invoices_contract_id_period_kind_key" ON "invoices"("contract_id", "period", "kind");

