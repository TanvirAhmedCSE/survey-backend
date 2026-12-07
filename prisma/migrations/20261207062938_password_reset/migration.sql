-- AlterTable
ALTER TABLE "User" ADD COLUMN     "resetAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "resetCodeHash" TEXT,
ADD COLUMN     "resetExpiresAt" TIMESTAMP(3),
ADD COLUMN     "resetSentAt" TIMESTAMP(3);
