-- Carmia Capture screens update the courses that use them (retro item 6): image updates without a refresh run.
ALTER TABLE "CourseImageUpdate" ALTER COLUMN "runId" DROP NOT NULL;
ALTER TABLE "CourseImageUpdate" ALTER COLUMN "recipeId" SET DEFAULT '';
ALTER TABLE "CourseImageUpdate" ADD COLUMN "captureId" TEXT;
CREATE INDEX "CourseImageUpdate_captureId_idx" ON "CourseImageUpdate"("captureId");
ALTER TABLE "Asset" ADD COLUMN "captureClick" BOOLEAN NOT NULL DEFAULT false;
