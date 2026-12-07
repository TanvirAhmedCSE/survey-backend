-- AlterTable
ALTER TABLE "Response"
ADD COLUMN "lateSeconds" INTEGER,
ADD COLUMN "deadlineAt" TIMESTAMP(3),
ADD COLUMN "graceMinutes" INTEGER;

-- Backfill old responses with the survey's current deadline (best data available)
UPDATE "Response" r
SET "deadlineAt" = s."deadline", "graceMinutes" = s."graceMinutes"
FROM "Survey" s
WHERE r."surveyId" = s."id" AND s."deadline" IS NOT NULL;