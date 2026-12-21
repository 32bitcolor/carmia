-- Images saved from a Carmia Capture screen (Save as image).
ALTER TABLE "Asset" ADD COLUMN "captureId" TEXT;
ALTER TABLE "Asset" ADD COLUMN "captureVersion" INTEGER;
CREATE INDEX "Asset_captureId_idx" ON "Asset"("captureId");
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_captureId_fkey" FOREIGN KEY ("captureId") REFERENCES "WebCapture"("id") ON DELETE SET NULL ON UPDATE CASCADE;
