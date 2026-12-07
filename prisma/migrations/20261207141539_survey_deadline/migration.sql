-- AlterTable
ALTER TABLE "Response" ADD COLUMN     "lateMinutes" INTEGER;

-- AlterTable
ALTER TABLE "Survey" ADD COLUMN     "deadline" TIMESTAMP(3),
ADD COLUMN     "graceMinutes" INTEGER NOT NULL DEFAULT 0;
