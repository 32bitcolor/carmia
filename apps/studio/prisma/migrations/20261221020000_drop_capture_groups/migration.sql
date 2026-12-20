-- Captures are no longer grouped into simulations.
DROP INDEX IF EXISTS "WebCapture_collectionId_groupKey_idx";
ALTER TABLE "WebCapture" DROP COLUMN IF EXISTS "groupKey", DROP COLUMN IF EXISTS "groupName";
