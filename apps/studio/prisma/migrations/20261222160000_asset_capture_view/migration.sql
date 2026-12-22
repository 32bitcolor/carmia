-- The view (scroll positions) an image was saved from a captured screen with, so updates keep its framing.
ALTER TABLE "Asset" ADD COLUMN "captureView" JSONB;
