-- Server recapture: app connections (a sealed session per app, never a password), the organization switch, and the
-- collection's connection.
ALTER TABLE "OrgSettings" ADD COLUMN "serverRecapture" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "AppConnection" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "startUrl" TEXT NOT NULL,
    "allowedHosts" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "viewportWidth" INTEGER NOT NULL DEFAULT 1280,
    "viewportHeight" INTEGER NOT NULL DEFAULT 800,
    "session" BYTEA,
    "status" TEXT NOT NULL DEFAULT 'new',
    "connectedAt" TIMESTAMP(3),
    "connectedById" TEXT,
    "checkedAt" TIMESTAMP(3),
    "checkNote" TEXT NOT NULL DEFAULT '',
    "remindedAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AppConnection_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AppConnection_orgId_idx" ON "AppConnection"("orgId");
ALTER TABLE "AppConnection" ADD CONSTRAINT "AppConnection_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AppConnection" ADD CONSTRAINT "AppConnection_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "WebCaptureCollection" ADD COLUMN "appConnectionId" TEXT;
ALTER TABLE "WebCaptureCollection" ADD CONSTRAINT "WebCaptureCollection_appConnectionId_fkey" FOREIGN KEY ("appConnectionId") REFERENCES "AppConnection"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Hosted organizations: every row belongs to an organization (see 20261220202733_web_captures).
DROP TRIGGER IF EXISTS carmia_org_guard ON "AppConnection";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId" ON "AppConnection" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard();
