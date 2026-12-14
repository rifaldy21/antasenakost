-- AlterTable
ALTER TABLE "tickets" ADD COLUMN     "sla_escalated_at" TIMESTAMPTZ;

-- CreateIndex
CREATE INDEX "tickets_tenant_id_created_at_idx" ON "tickets"("tenant_id", "created_at");

-- CreateIndex
CREATE INDEX "tickets_status_sla_due_at_idx" ON "tickets"("status", "sla_due_at");

-- CreateIndex
CREATE INDEX "tickets_status_resolved_at_idx" ON "tickets"("status", "resolved_at");
