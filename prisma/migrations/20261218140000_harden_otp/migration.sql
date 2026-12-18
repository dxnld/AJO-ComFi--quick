-- AlterTable
ALTER TABLE "Otp" ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "Otp_phone_createdAt_idx" ON "Otp"("phone", "createdAt");

-- Plain-text codes stored before this migration are no longer valid:
-- new codes are stored as HMAC hashes, so drop any unverified legacy rows.
DELETE FROM "Otp" WHERE "verified" = false;
