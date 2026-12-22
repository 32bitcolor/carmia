-- Server recapture, phase 4: runs of a whole collection, on demand or on a schedule, with a report.
ALTER TABLE "WebCaptureCollection" ADD COLUMN "serverSchedule" TEXT NOT NULL DEFAULT 'off',
  ADD COLUMN "serverScheduledAt" TIMESTAMP(3);
-- When the server last looked at a screen and found it unchanged.
ALTER TABLE "WebCapture" ADD COLUMN "checkedAt" TIMESTAMP(3);

CREATE TABLE "ServerRecaptureRun" (
  "id" TEXT NOT NULL,
  "orgId" TEXT NOT NULL,
  "collectionId" TEXT NOT NULL,
  "trigger" TEXT NOT NULL DEFAULT 'manual',
  "status" TEXT NOT NULL DEFAULT 'running',
  "note" TEXT NOT NULL DEFAULT '',
  "items" JSONB NOT NULL DEFAULT '[]',
  "startedById" TEXT NOT NULL,
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "aliveAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "finishedAt" TIMESTAMP(3),
  CONSTRAINT "ServerRecaptureRun_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ServerRecaptureRun_orgId_idx" ON "ServerRecaptureRun"("orgId");
CREATE INDEX "ServerRecaptureRun_collectionId_startedAt_idx" ON "ServerRecaptureRun"("collectionId", "startedAt");
CREATE INDEX "ServerRecaptureRun_status_idx" ON "ServerRecaptureRun"("status");
ALTER TABLE "ServerRecaptureRun" ADD CONSTRAINT "ServerRecaptureRun_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ServerRecaptureRun" ADD CONSTRAINT "ServerRecaptureRun_collectionId_fkey" FOREIGN KEY ("collectionId") REFERENCES "WebCaptureCollection"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ServerRecaptureRun" ADD CONSTRAINT "ServerRecaptureRun_startedById_fkey" FOREIGN KEY ("startedById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hosted organizations: every row belongs to an organization (see 20261220202733_web_captures).
DROP TRIGGER IF EXISTS carmia_org_guard ON "ServerRecaptureRun";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId" ON "ServerRecaptureRun" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard();
