-- CreateTable
CREATE TABLE "WebCaptureCollection" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "appUrl" TEXT NOT NULL DEFAULT '',
    "viewportWidth" INTEGER NOT NULL DEFAULT 0,
    "viewportHeight" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WebCaptureCollection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WebCapture" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "collectionId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT '',
    "viewport" JSONB NOT NULL,
    "click" JSONB,
    "scroll" JSONB NOT NULL DEFAULT '[]',
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WebCapture_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WebCaptureVersion" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "captureId" TEXT NOT NULL,
    "n" INTEGER NOT NULL,
    "htmlKey" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'capture',
    "ops" JSONB NOT NULL DEFAULT '[]',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WebCaptureVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WebCaptureAsset" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WebCaptureAsset_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WebCaptureCollection_orgId_idx" ON "WebCaptureCollection"("orgId");

-- CreateIndex
CREATE INDEX "WebCapture_collectionId_position_idx" ON "WebCapture"("collectionId", "position");

-- CreateIndex
CREATE INDEX "WebCapture_orgId_idx" ON "WebCapture"("orgId");

-- CreateIndex
CREATE INDEX "WebCaptureVersion_orgId_idx" ON "WebCaptureVersion"("orgId");

-- CreateIndex
CREATE UNIQUE INDEX "WebCaptureVersion_captureId_n_key" ON "WebCaptureVersion"("captureId", "n");

-- CreateIndex
CREATE INDEX "WebCaptureAsset_orgId_idx" ON "WebCaptureAsset"("orgId");

-- CreateIndex
CREATE UNIQUE INDEX "WebCaptureAsset_orgId_sha256_key" ON "WebCaptureAsset"("orgId", "sha256");

-- AddForeignKey
ALTER TABLE "WebCaptureCollection" ADD CONSTRAINT "WebCaptureCollection_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WebCaptureCollection" ADD CONSTRAINT "WebCaptureCollection_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WebCapture" ADD CONSTRAINT "WebCapture_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WebCapture" ADD CONSTRAINT "WebCapture_collectionId_fkey" FOREIGN KEY ("collectionId") REFERENCES "WebCaptureCollection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WebCapture" ADD CONSTRAINT "WebCapture_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WebCaptureVersion" ADD CONSTRAINT "WebCaptureVersion_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WebCaptureVersion" ADD CONSTRAINT "WebCaptureVersion_captureId_fkey" FOREIGN KEY ("captureId") REFERENCES "WebCapture"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WebCaptureVersion" ADD CONSTRAINT "WebCaptureVersion_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WebCaptureAsset" ADD CONSTRAINT "WebCaptureAsset_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hosted organizations: every row belongs to an organization, and the guard trigger refuses (or fills from the
-- parent) cross-organization references, as for every other per-organization table.
DROP TRIGGER IF EXISTS carmia_org_guard ON "WebCaptureCollection";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId" ON "WebCaptureCollection" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard();
DROP TRIGGER IF EXISTS carmia_org_guard ON "WebCapture";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId", "collectionId" ON "WebCapture" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard('collectionId', 'WebCaptureCollection');
DROP TRIGGER IF EXISTS carmia_org_guard ON "WebCaptureVersion";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId", "captureId" ON "WebCaptureVersion" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard('captureId', 'WebCapture');
DROP TRIGGER IF EXISTS carmia_org_guard ON "WebCaptureAsset";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId" ON "WebCaptureAsset" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard();
