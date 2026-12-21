-- First-run setup (/welcome): when the owner finished or skipped it.
ALTER TABLE "OrgSettings" ADD COLUMN "setupCompletedAt" TIMESTAMP(3);
-- Organizations already in use count as set up; a fresh install's organization (no members yet) doesn't.
UPDATE "OrgSettings" s SET "setupCompletedAt" = CURRENT_TIMESTAMP
WHERE EXISTS (SELECT 1 FROM "Membership" m WHERE m."orgId" = s."id");
