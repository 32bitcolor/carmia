-- Carmia Capture is for course screenshots, not demo tours: screens no longer carry step text or a step type.
ALTER TABLE "WebCapture" DROP COLUMN "stepText";
ALTER TABLE "WebCapture" DROP COLUMN "stepType";
