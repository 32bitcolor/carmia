-- Out-of-date screens: per-collection recapture reminders (retro item 6).
ALTER TABLE "WebCaptureCollection" ADD COLUMN "recaptureEveryDays" INTEGER;
ALTER TABLE "WebCaptureCollection" ADD COLUMN "recaptureRemindedAt" TIMESTAMP(3);
