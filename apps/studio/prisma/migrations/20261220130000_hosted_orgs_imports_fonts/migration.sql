-- Hosted organizations, part 2 (docs/research/hosted-orgs-plan.md): the bulk import queue and the font library
-- arrived on main after 20261220120000_hosted_orgs. Their rows belong to an organization like everything else:
-- existing rows go to the install's first organization ('default'), jobs to their batch's, and the same guard
-- trigger refuses cross-organization references. Idempotent. (OrgSettings.brandEditors needs nothing: OrgSettings
-- is already one row per organization.)

-- ImportBatch
ALTER TABLE "ImportBatch" ADD COLUMN IF NOT EXISTS "orgId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "ImportBatch" ALTER COLUMN "orgId" DROP DEFAULT;
CREATE INDEX IF NOT EXISTS "ImportBatch_orgId_idx" ON "ImportBatch"("orgId");
DO $$ BEGIN
  ALTER TABLE "ImportBatch" ADD CONSTRAINT "ImportBatch_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ImportJob
ALTER TABLE "ImportJob" ADD COLUMN IF NOT EXISTS "orgId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "ImportJob" ALTER COLUMN "orgId" DROP DEFAULT;
CREATE INDEX IF NOT EXISTS "ImportJob_orgId_idx" ON "ImportJob"("orgId");
DO $$ BEGIN
  ALTER TABLE "ImportJob" ADD CONSTRAINT "ImportJob_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- FontFamily
ALTER TABLE "FontFamily" ADD COLUMN IF NOT EXISTS "orgId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "FontFamily" ALTER COLUMN "orgId" DROP DEFAULT;
CREATE INDEX IF NOT EXISTS "FontFamily_orgId_idx" ON "FontFamily"("orgId");
DO $$ BEGIN
  ALTER TABLE "FontFamily" ADD CONSTRAINT "FontFamily_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Jobs belong to their batch's organization.
UPDATE "ImportJob" j SET "orgId" = b."orgId" FROM "ImportBatch" b WHERE b."id" = j."batchId" AND j."orgId" <> b."orgId";

DROP TRIGGER IF EXISTS carmia_org_guard ON "ImportBatch";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId", "folderId", "brandKitId" ON "ImportBatch" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard('folderId', 'Folder', 'brandKitId', 'BrandKit');
DROP TRIGGER IF EXISTS carmia_org_guard ON "ImportJob";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId", "batchId", "parentId", "courseId" ON "ImportJob" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard('batchId', 'ImportBatch', 'parentId', 'ImportJob', 'courseId', 'Course');
DROP TRIGGER IF EXISTS carmia_org_guard ON "FontFamily";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId" ON "FontFamily" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard();
