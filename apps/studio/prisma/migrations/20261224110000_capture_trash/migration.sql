-- Deleted captures and collections can be restored for 30 days, like courses.
ALTER TABLE "WebCaptureCollection" ADD COLUMN "deletedAt" TIMESTAMP(3), ADD COLUMN "deletedById" TEXT;
ALTER TABLE "WebCapture" ADD COLUMN "deletedAt" TIMESTAMP(3), ADD COLUMN "deletedById" TEXT;
CREATE INDEX "WebCaptureCollection_deletedAt_idx" ON "WebCaptureCollection"("deletedAt");
CREATE INDEX "WebCapture_deletedAt_idx" ON "WebCapture"("deletedAt");
