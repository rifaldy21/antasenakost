-- DropIndex
DROP INDEX "price_changes_approval_id_key";

-- AlterTable
ALTER TABLE "price_changes" ADD COLUMN     "created_by_id" UUID,
ADD COLUMN     "new_daily" INTEGER,
ADD COLUMN     "old_daily" INTEGER,
ADD COLUMN     "reason" TEXT;

-- CreateIndex
CREATE INDEX "price_changes_room_id_effective_date_idx" ON "price_changes"("room_id", "effective_date");

-- CreateIndex
CREATE INDEX "price_changes_approval_id_idx" ON "price_changes"("approval_id");

-- CreateIndex
CREATE INDEX "price_changes_applied_at_effective_date_idx" ON "price_changes"("applied_at", "effective_date");

-- AddForeignKey
ALTER TABLE "price_changes" ADD CONSTRAINT "price_changes_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
