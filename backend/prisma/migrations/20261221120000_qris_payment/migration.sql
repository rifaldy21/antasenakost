-- Pembayaran tagihan lewat QRIS merchant per properti.

-- AlterEnum
ALTER TYPE "PaymentMethod" ADD VALUE 'QRIS';

-- AlterTable
ALTER TABLE "property_settings" ADD COLUMN     "qris_file_id" UUID;
