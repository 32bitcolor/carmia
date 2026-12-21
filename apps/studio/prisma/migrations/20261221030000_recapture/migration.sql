-- Recapture: a pending recapture per capture, and the as-taken page of a recapture version.
ALTER TABLE "WebCapture" ADD COLUMN "recapture" JSONB;
ALTER TABLE "WebCaptureVersion" ADD COLUMN "baseKey" TEXT;
