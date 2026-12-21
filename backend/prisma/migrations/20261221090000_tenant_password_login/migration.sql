-- Login penghuni dengan email + password; token reset password bisa milik pengguna atau penghuni.

-- AlterTable
ALTER TABLE "tenants" ADD COLUMN     "email" TEXT,
ADD COLUMN     "password_hash" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "tenants_email_key" ON "tenants"("email");

-- AlterTable
ALTER TABLE "password_tokens" ALTER COLUMN "user_id" DROP NOT NULL,
ADD COLUMN     "tenant_id" UUID;

-- AddForeignKey
ALTER TABLE "password_tokens" ADD CONSTRAINT "password_tokens_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
