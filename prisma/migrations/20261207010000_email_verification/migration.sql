-- AlterTable
ALTER TABLE "User"
  ADD COLUMN "emailVerified" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "verifyCodeHash" TEXT,
  ADD COLUMN "verifyExpiresAt" TIMESTAMP(3),
  ADD COLUMN "verifyAttempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "verifySentAt" TIMESTAMP(3);

-- Existing users registered before verification existed: treat them as verified
UPDATE "User" SET "emailVerified" = true;