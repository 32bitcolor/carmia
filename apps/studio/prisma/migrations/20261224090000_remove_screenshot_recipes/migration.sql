-- The old screenshot tool (capture profiles, recipes, refresh runs) is gone: server recapture replaces it.
-- Its pictures stay in the image library; its saved app sign-ins are deleted with its tables.

-- A screenshot's name, alt text, labels and folder lived on its recipe: move them onto its newest picture.
UPDATE "Asset" a SET
  "name" = r."name" || '.webp',
  "alt" = CASE WHEN a."alt" = '' THEN r."alt" ELSE a."alt" END,
  "labels" = CASE WHEN cardinality(a."labels") = 0 THEN r."labels" ELSE a."labels" END,
  "folderId" = COALESCE(a."folderId", r."folderId"),
  "archivedAt" = COALESCE(a."archivedAt", r."archivedAt")
FROM "CaptureRecipe" r
JOIN LATERAL (SELECT "assetKey" FROM "CaptureVersion" WHERE "recipeId" = r."id" ORDER BY "version" DESC LIMIT 1) v ON true
WHERE a."key" = v."assetKey";

-- Older versions were hidden from the library behind the newest: keep them, archived.
UPDATE "Asset" a SET "archivedAt" = now()
FROM "CaptureVersion" v
WHERE a."key" = v."assetKey" AND a."archivedAt" IS NULL
  AND EXISTS (SELECT 1 FROM "CaptureVersion" n WHERE n."recipeId" = v."recipeId" AND n."version" > v."version");

-- Image updates waiting for review stay; they no longer point at a run or a recipe.
DROP TRIGGER IF EXISTS carmia_org_guard ON "CourseImageUpdate";
ALTER TABLE "CourseImageUpdate" DROP CONSTRAINT "CourseImageUpdate_runId_fkey";
ALTER TABLE "CourseImageUpdate" DROP COLUMN "runId", DROP COLUMN "recipeId";
ALTER TABLE "CourseImageUpdate" RENAME COLUMN "recipeName" TO "imageName";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId", "courseId" ON "CourseImageUpdate" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard('courseId', 'Course');

DROP TABLE "CaptureVersion";
DROP TABLE "CaptureRecipe";
DROP TABLE "CaptureRun";
DROP TABLE "CaptureProfile";

-- Notices about refresh runs link to pages that are gone.
DELETE FROM "Notification" WHERE "kind" = 'refresh-failed';
