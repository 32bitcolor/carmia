-- AlterTable
ALTER TABLE "CaptureProfile" ADD COLUMN     "lastScheduledAt" TIMESTAMP(3),
ADD COLUMN     "schedule" TEXT NOT NULL DEFAULT 'off',
ADD COLUMN     "scheduleDay" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "scheduleHour" INTEGER NOT NULL DEFAULT 6;

-- AlterTable
ALTER TABLE "CaptureRun" ADD COLUMN     "trigger" TEXT NOT NULL DEFAULT 'manual';

-- AlterTable
ALTER TABLE "OrgSettings" ADD COLUMN     "emailNotifications" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "slackEvents" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "slackWebhook" BYTEA,
ADD COLUMN     "timezone" TEXT NOT NULL DEFAULT 'UTC';
