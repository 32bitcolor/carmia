-- Hosted organizations (docs/research/hosted-orgs-plan.md).
-- One install hosts many organizations; a self-hosted install's existing data moves into the "default" organization.
-- Written to be idempotent: every step is guarded, so running it again (or on an empty database) is safe.

DO $$ BEGIN CREATE TYPE "OrgStatus" AS ENUM ('ACTIVE', 'SUSPENDED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "Organization" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "status" "OrgStatus" NOT NULL DEFAULT 'ACTIVE',
    "suspendedAt" TIMESTAMP(3),
    "suspendedReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Organization_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "Organization_slug_key" ON "Organization"("slug");

-- The default organization owns everything that exists today.
INSERT INTO "Organization" ("id", "name", "slug")
SELECT 'default', COALESCE((SELECT "name" FROM "OrgSettings" WHERE "id" IN ('org', 'default') ORDER BY "id" = 'default' DESC LIMIT 1), 'Carmia'), 'default'
ON CONFLICT DO NOTHING;

-- Organization settings: one row per organization, keyed by its id.
UPDATE "OrgSettings" SET "id" = 'default' WHERE "id" = 'org' AND NOT EXISTS (SELECT 1 FROM "OrgSettings" WHERE "id" = 'default');
DELETE FROM "OrgSettings" WHERE "id" NOT IN (SELECT "id" FROM "Organization");
INSERT INTO "OrgSettings" ("id", "updatedAt") VALUES ('default', CURRENT_TIMESTAMP) ON CONFLICT DO NOTHING;
ALTER TABLE "OrgSettings" ALTER COLUMN "id" DROP DEFAULT;
DO $$ BEGIN
  ALTER TABLE "OrgSettings" ADD CONSTRAINT "OrgSettings_id_fkey" FOREIGN KEY ("id") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Folder
ALTER TABLE "Folder" ADD COLUMN IF NOT EXISTS "orgId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "Folder" ALTER COLUMN "orgId" DROP DEFAULT;
CREATE INDEX IF NOT EXISTS "Folder_orgId_idx" ON "Folder"("orgId");
DO $$ BEGIN
  ALTER TABLE "Folder" ADD CONSTRAINT "Folder_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- FolderMember
ALTER TABLE "FolderMember" ADD COLUMN IF NOT EXISTS "orgId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "FolderMember" ALTER COLUMN "orgId" DROP DEFAULT;
CREATE INDEX IF NOT EXISTS "FolderMember_orgId_idx" ON "FolderMember"("orgId");
DO $$ BEGIN
  ALTER TABLE "FolderMember" ADD CONSTRAINT "FolderMember_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- CourseShare
ALTER TABLE "CourseShare" ADD COLUMN IF NOT EXISTS "orgId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "CourseShare" ALTER COLUMN "orgId" DROP DEFAULT;
CREATE INDEX IF NOT EXISTS "CourseShare_orgId_idx" ON "CourseShare"("orgId");
DO $$ BEGIN
  ALTER TABLE "CourseShare" ADD CONSTRAINT "CourseShare_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Shortcut
ALTER TABLE "Shortcut" ADD COLUMN IF NOT EXISTS "orgId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "Shortcut" ALTER COLUMN "orgId" DROP DEFAULT;
CREATE INDEX IF NOT EXISTS "Shortcut_orgId_idx" ON "Shortcut"("orgId");
DO $$ BEGIN
  ALTER TABLE "Shortcut" ADD CONSTRAINT "Shortcut_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Course
ALTER TABLE "Course" ADD COLUMN IF NOT EXISTS "orgId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "Course" ALTER COLUMN "orgId" DROP DEFAULT;
CREATE INDEX IF NOT EXISTS "Course_orgId_idx" ON "Course"("orgId");
DO $$ BEGIN
  ALTER TABLE "Course" ADD CONSTRAINT "Course_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Asset
ALTER TABLE "Asset" ADD COLUMN IF NOT EXISTS "orgId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "Asset" ALTER COLUMN "orgId" DROP DEFAULT;
CREATE INDEX IF NOT EXISTS "Asset_orgId_idx" ON "Asset"("orgId");
DO $$ BEGIN
  ALTER TABLE "Asset" ADD CONSTRAINT "Asset_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ImageFolder
ALTER TABLE "ImageFolder" ADD COLUMN IF NOT EXISTS "orgId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "ImageFolder" ALTER COLUMN "orgId" DROP DEFAULT;
CREATE INDEX IF NOT EXISTS "ImageFolder_orgId_idx" ON "ImageFolder"("orgId");
DO $$ BEGIN
  ALTER TABLE "ImageFolder" ADD CONSTRAINT "ImageFolder_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ApiToken
ALTER TABLE "ApiToken" ADD COLUMN IF NOT EXISTS "orgId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "ApiToken" ALTER COLUMN "orgId" DROP DEFAULT;
CREATE INDEX IF NOT EXISTS "ApiToken_orgId_idx" ON "ApiToken"("orgId");
DO $$ BEGIN
  ALTER TABLE "ApiToken" ADD CONSTRAINT "ApiToken_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- OAuthCode
ALTER TABLE "OAuthCode" ADD COLUMN IF NOT EXISTS "orgId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "OAuthCode" ALTER COLUMN "orgId" DROP DEFAULT;
CREATE INDEX IF NOT EXISTS "OAuthCode_orgId_idx" ON "OAuthCode"("orgId");
DO $$ BEGIN
  ALTER TABLE "OAuthCode" ADD CONSTRAINT "OAuthCode_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- BrandKit
ALTER TABLE "BrandKit" ADD COLUMN IF NOT EXISTS "orgId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "BrandKit" ALTER COLUMN "orgId" DROP DEFAULT;
CREATE INDEX IF NOT EXISTS "BrandKit_orgId_idx" ON "BrandKit"("orgId");
DO $$ BEGIN
  ALTER TABLE "BrandKit" ADD CONSTRAINT "BrandKit_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- BlockTemplate
ALTER TABLE "BlockTemplate" ADD COLUMN IF NOT EXISTS "orgId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "BlockTemplate" ALTER COLUMN "orgId" DROP DEFAULT;
CREATE INDEX IF NOT EXISTS "BlockTemplate_orgId_idx" ON "BlockTemplate"("orgId");
DO $$ BEGIN
  ALTER TABLE "BlockTemplate" ADD CONSTRAINT "BlockTemplate_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- LibraryBank
ALTER TABLE "LibraryBank" ADD COLUMN IF NOT EXISTS "orgId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "LibraryBank" ALTER COLUMN "orgId" DROP DEFAULT;
CREATE INDEX IF NOT EXISTS "LibraryBank_orgId_idx" ON "LibraryBank"("orgId");
DO $$ BEGIN
  ALTER TABLE "LibraryBank" ADD CONSTRAINT "LibraryBank_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- AuditEvent
ALTER TABLE "AuditEvent" ADD COLUMN IF NOT EXISTS "orgId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "AuditEvent" ALTER COLUMN "orgId" DROP DEFAULT;
CREATE INDEX IF NOT EXISTS "AuditEvent_orgId_idx" ON "AuditEvent"("orgId");
DO $$ BEGIN
  ALTER TABLE "AuditEvent" ADD CONSTRAINT "AuditEvent_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- CaptureProfile
ALTER TABLE "CaptureProfile" ADD COLUMN IF NOT EXISTS "orgId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "CaptureProfile" ALTER COLUMN "orgId" DROP DEFAULT;
CREATE INDEX IF NOT EXISTS "CaptureProfile_orgId_idx" ON "CaptureProfile"("orgId");
DO $$ BEGIN
  ALTER TABLE "CaptureProfile" ADD CONSTRAINT "CaptureProfile_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- CaptureRun
ALTER TABLE "CaptureRun" ADD COLUMN IF NOT EXISTS "orgId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "CaptureRun" ALTER COLUMN "orgId" DROP DEFAULT;
CREATE INDEX IF NOT EXISTS "CaptureRun_orgId_idx" ON "CaptureRun"("orgId");
DO $$ BEGIN
  ALTER TABLE "CaptureRun" ADD CONSTRAINT "CaptureRun_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Notification
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "orgId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "Notification" ALTER COLUMN "orgId" DROP DEFAULT;
CREATE INDEX IF NOT EXISTS "Notification_orgId_idx" ON "Notification"("orgId");
DO $$ BEGIN
  ALTER TABLE "Notification" ADD CONSTRAINT "Notification_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- FileReview
ALTER TABLE "FileReview" ADD COLUMN IF NOT EXISTS "orgId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "FileReview" ALTER COLUMN "orgId" DROP DEFAULT;
CREATE INDEX IF NOT EXISTS "FileReview_orgId_idx" ON "FileReview"("orgId");
DO $$ BEGIN
  ALTER TABLE "FileReview" ADD CONSTRAINT "FileReview_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- LtiPlatform
ALTER TABLE "LtiPlatform" ADD COLUMN IF NOT EXISTS "orgId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "LtiPlatform" ALTER COLUMN "orgId" DROP DEFAULT;
CREATE INDEX IF NOT EXISTS "LtiPlatform_orgId_idx" ON "LtiPlatform"("orgId");
DO $$ BEGIN
  ALTER TABLE "LtiPlatform" ADD CONSTRAINT "LtiPlatform_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- LtiRegistration
ALTER TABLE "LtiRegistration" ADD COLUMN IF NOT EXISTS "orgId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "LtiRegistration" ALTER COLUMN "orgId" DROP DEFAULT;
CREATE INDEX IF NOT EXISTS "LtiRegistration_orgId_idx" ON "LtiRegistration"("orgId");
DO $$ BEGIN
  ALTER TABLE "LtiRegistration" ADD CONSTRAINT "LtiRegistration_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ScimGroup
ALTER TABLE "ScimGroup" ADD COLUMN IF NOT EXISTS "orgId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "ScimGroup" ALTER COLUMN "orgId" DROP DEFAULT;
CREATE INDEX IF NOT EXISTS "ScimGroup_orgId_idx" ON "ScimGroup"("orgId");
DO $$ BEGIN
  ALTER TABLE "ScimGroup" ADD CONSTRAINT "ScimGroup_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ReviewLink
ALTER TABLE "ReviewLink" ADD COLUMN IF NOT EXISTS "orgId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "ReviewLink" ALTER COLUMN "orgId" DROP DEFAULT;
CREATE INDEX IF NOT EXISTS "ReviewLink_orgId_idx" ON "ReviewLink"("orgId");
DO $$ BEGIN
  ALTER TABLE "ReviewLink" ADD CONSTRAINT "ReviewLink_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- LivePackage
ALTER TABLE "LivePackage" ADD COLUMN IF NOT EXISTS "orgId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "LivePackage" ALTER COLUMN "orgId" DROP DEFAULT;
CREATE INDEX IF NOT EXISTS "LivePackage_orgId_idx" ON "LivePackage"("orgId");
DO $$ BEGIN
  ALTER TABLE "LivePackage" ADD CONSTRAINT "LivePackage_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- SurveyResponse
ALTER TABLE "SurveyResponse" ADD COLUMN IF NOT EXISTS "orgId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "SurveyResponse" ALTER COLUMN "orgId" DROP DEFAULT;
CREATE INDEX IF NOT EXISTS "SurveyResponse_orgId_idx" ON "SurveyResponse"("orgId");
DO $$ BEGIN
  ALTER TABLE "SurveyResponse" ADD CONSTRAINT "SurveyResponse_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- AnswerEvent
ALTER TABLE "AnswerEvent" ADD COLUMN IF NOT EXISTS "orgId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "AnswerEvent" ALTER COLUMN "orgId" DROP DEFAULT;
CREATE INDEX IF NOT EXISTS "AnswerEvent_orgId_idx" ON "AnswerEvent"("orgId");
DO $$ BEGIN
  ALTER TABLE "AnswerEvent" ADD CONSTRAINT "AnswerEvent_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- LiveSession
ALTER TABLE "LiveSession" ADD COLUMN IF NOT EXISTS "orgId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "LiveSession" ALTER COLUMN "orgId" DROP DEFAULT;
CREATE INDEX IF NOT EXISTS "LiveSession_orgId_idx" ON "LiveSession"("orgId");
DO $$ BEGIN
  ALTER TABLE "LiveSession" ADD CONSTRAINT "LiveSession_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ReviewRequest
ALTER TABLE "ReviewRequest" ADD COLUMN IF NOT EXISTS "orgId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "ReviewRequest" ALTER COLUMN "orgId" DROP DEFAULT;
CREATE INDEX IF NOT EXISTS "ReviewRequest_orgId_idx" ON "ReviewRequest"("orgId");
DO $$ BEGIN
  ALTER TABLE "ReviewRequest" ADD CONSTRAINT "ReviewRequest_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ReviewVersion
ALTER TABLE "ReviewVersion" ADD COLUMN IF NOT EXISTS "orgId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "ReviewVersion" ALTER COLUMN "orgId" DROP DEFAULT;
CREATE INDEX IF NOT EXISTS "ReviewVersion_orgId_idx" ON "ReviewVersion"("orgId");
DO $$ BEGIN
  ALTER TABLE "ReviewVersion" ADD CONSTRAINT "ReviewVersion_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ReviewCompletion
ALTER TABLE "ReviewCompletion" ADD COLUMN IF NOT EXISTS "orgId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "ReviewCompletion" ALTER COLUMN "orgId" DROP DEFAULT;
CREATE INDEX IF NOT EXISTS "ReviewCompletion_orgId_idx" ON "ReviewCompletion"("orgId");
DO $$ BEGIN
  ALTER TABLE "ReviewCompletion" ADD CONSTRAINT "ReviewCompletion_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Comment
ALTER TABLE "Comment" ADD COLUMN IF NOT EXISTS "orgId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "Comment" ALTER COLUMN "orgId" DROP DEFAULT;
CREATE INDEX IF NOT EXISTS "Comment_orgId_idx" ON "Comment"("orgId");
DO $$ BEGIN
  ALTER TABLE "Comment" ADD CONSTRAINT "Comment_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- CaptureRecipe
ALTER TABLE "CaptureRecipe" ADD COLUMN IF NOT EXISTS "orgId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "CaptureRecipe" ALTER COLUMN "orgId" DROP DEFAULT;
CREATE INDEX IF NOT EXISTS "CaptureRecipe_orgId_idx" ON "CaptureRecipe"("orgId");
DO $$ BEGIN
  ALTER TABLE "CaptureRecipe" ADD CONSTRAINT "CaptureRecipe_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- CaptureVersion
ALTER TABLE "CaptureVersion" ADD COLUMN IF NOT EXISTS "orgId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "CaptureVersion" ALTER COLUMN "orgId" DROP DEFAULT;
CREATE INDEX IF NOT EXISTS "CaptureVersion_orgId_idx" ON "CaptureVersion"("orgId");
DO $$ BEGIN
  ALTER TABLE "CaptureVersion" ADD CONSTRAINT "CaptureVersion_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- CourseImageUpdate
ALTER TABLE "CourseImageUpdate" ADD COLUMN IF NOT EXISTS "orgId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "CourseImageUpdate" ALTER COLUMN "orgId" DROP DEFAULT;
CREATE INDEX IF NOT EXISTS "CourseImageUpdate_orgId_idx" ON "CourseImageUpdate"("orgId");
DO $$ BEGIN
  ALTER TABLE "CourseImageUpdate" ADD CONSTRAINT "CourseImageUpdate_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- CourseSnapshot
ALTER TABLE "CourseSnapshot" ADD COLUMN IF NOT EXISTS "orgId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "CourseSnapshot" ALTER COLUMN "orgId" DROP DEFAULT;
CREATE INDEX IF NOT EXISTS "CourseSnapshot_orgId_idx" ON "CourseSnapshot"("orgId");
DO $$ BEGIN
  ALTER TABLE "CourseSnapshot" ADD CONSTRAINT "CourseSnapshot_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- SourceFile
ALTER TABLE "SourceFile" ADD COLUMN IF NOT EXISTS "orgId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "SourceFile" ALTER COLUMN "orgId" DROP DEFAULT;
CREATE INDEX IF NOT EXISTS "SourceFile_orgId_idx" ON "SourceFile"("orgId");
DO $$ BEGIN
  ALTER TABLE "SourceFile" ADD CONSTRAINT "SourceFile_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- DeckPresentation
ALTER TABLE "DeckPresentation" ADD COLUMN IF NOT EXISTS "orgId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "DeckPresentation" ALTER COLUMN "orgId" DROP DEFAULT;
CREATE INDEX IF NOT EXISTS "DeckPresentation_orgId_idx" ON "DeckPresentation"("orgId");
DO $$ BEGIN
  ALTER TABLE "DeckPresentation" ADD CONSTRAINT "DeckPresentation_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- FileReviewVersion
ALTER TABLE "FileReviewVersion" ADD COLUMN IF NOT EXISTS "orgId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "FileReviewVersion" ALTER COLUMN "orgId" DROP DEFAULT;
CREATE INDEX IF NOT EXISTS "FileReviewVersion_orgId_idx" ON "FileReviewVersion"("orgId");
DO $$ BEGIN
  ALTER TABLE "FileReviewVersion" ADD CONSTRAINT "FileReviewVersion_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- FileComment
ALTER TABLE "FileComment" ADD COLUMN IF NOT EXISTS "orgId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "FileComment" ALTER COLUMN "orgId" DROP DEFAULT;
CREATE INDEX IF NOT EXISTS "FileComment_orgId_idx" ON "FileComment"("orgId");
DO $$ BEGIN
  ALTER TABLE "FileComment" ADD CONSTRAINT "FileComment_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- CheckpointAnswer
ALTER TABLE "CheckpointAnswer" ADD COLUMN IF NOT EXISTS "orgId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "CheckpointAnswer" ALTER COLUMN "orgId" DROP DEFAULT;
CREATE INDEX IF NOT EXISTS "CheckpointAnswer_orgId_idx" ON "CheckpointAnswer"("orgId");
DO $$ BEGIN
  ALTER TABLE "CheckpointAnswer" ADD CONSTRAINT "CheckpointAnswer_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Memberships: a person's role (and identity links) per organization.
CREATE TABLE IF NOT EXISTS "Membership" (
    "orgId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'EDITOR',
    "disabledAt" TIMESTAMP(3),
    "ssoSubject" TEXT,
    "scimExternalId" TEXT,
    "scimManaged" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Membership_pkey" PRIMARY KEY ("orgId","userId")
);
CREATE UNIQUE INDEX IF NOT EXISTS "Membership_orgId_ssoSubject_key" ON "Membership"("orgId", "ssoSubject");
CREATE INDEX IF NOT EXISTS "Membership_userId_idx" ON "Membership"("userId");
DO $$ BEGIN
  ALTER TABLE "Membership" ADD CONSTRAINT "Membership_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "Membership" ADD CONSTRAINT "Membership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "operator" BOOLEAN NOT NULL DEFAULT false;

-- Move each person's role, suspension and identity links into a default-organization membership.
-- Owners of the existing install become its operators.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'User' AND column_name = 'role') THEN
    INSERT INTO "Membership" ("orgId", "userId", "role", "disabledAt", "ssoSubject", "scimExternalId", "scimManaged")
    SELECT 'default', "id", "role", "disabledAt", "ssoSubject", "scimExternalId", "scimManaged" FROM "User"
    ON CONFLICT DO NOTHING;
    UPDATE "User" SET "operator" = true WHERE "role" = 'OWNER';
    UPDATE "User" SET "disabledAt" = NULL;
  END IF;
END $$;
DROP INDEX IF EXISTS "User_ssoSubject_key";
ALTER TABLE "User" DROP COLUMN IF EXISTS "role", DROP COLUMN IF EXISTS "scimExternalId", DROP COLUMN IF EXISTS "scimManaged", DROP COLUMN IF EXISTS "ssoSubject";

-- Sessions remember the organization the browser is working in.
ALTER TABLE "Session" ADD COLUMN IF NOT EXISTS "orgId" TEXT, ADD COLUMN IF NOT EXISTS "ssoOrgId" TEXT;
UPDATE "Session" SET "orgId" = 'default' WHERE "orgId" IS NULL;

-- Defense in depth: a per-organization row can only reference rows of its own organization, takes its
-- organization from its parent when none is given, and can never move to another organization.
-- Arguments: pairs of (column, parent table); the parent is looked up by id.
CREATE OR REPLACE FUNCTION carmia_org_guard() RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE
  i int := 0;
  col text;
  parent text;
  pid text;
  porg text;
  r jsonb := to_jsonb(NEW);
BEGIN
  IF TG_OP = 'UPDATE' AND NEW."orgId" IS DISTINCT FROM OLD."orgId" THEN
    RAISE EXCEPTION 'carmia: % rows cannot move to another organization', TG_TABLE_NAME USING ERRCODE = 'check_violation';
  END IF;
  WHILE i < TG_NARGS LOOP
    col := TG_ARGV[i];
    parent := TG_ARGV[i + 1];
    i := i + 2;
    pid := r ->> col;
    CONTINUE WHEN pid IS NULL;
    EXECUTE format('SELECT "orgId" FROM %I WHERE "id" = $1', parent) INTO porg USING pid;
    CONTINUE WHEN porg IS NULL;
    IF NEW."orgId" IS NULL THEN
      NEW."orgId" := porg;
    ELSIF NEW."orgId" <> porg THEN
      RAISE EXCEPTION 'carmia: % cannot reference a % in another organization', TG_TABLE_NAME, parent USING ERRCODE = 'check_violation';
    END IF;
  END LOOP;
  IF NEW."orgId" IS NULL THEN
    RAISE EXCEPTION 'carmia: % needs an organization', TG_TABLE_NAME USING ERRCODE = 'not_null_violation';
  END IF;
  RETURN NEW;
END
$fn$;

DROP TRIGGER IF EXISTS carmia_org_guard ON "Folder";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId", "parentId" ON "Folder" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard('parentId', 'Folder');
DROP TRIGGER IF EXISTS carmia_org_guard ON "FolderMember";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId", "folderId" ON "FolderMember" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard('folderId', 'Folder');
DROP TRIGGER IF EXISTS carmia_org_guard ON "CourseShare";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId", "courseId" ON "CourseShare" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard('courseId', 'Course');
DROP TRIGGER IF EXISTS carmia_org_guard ON "Shortcut";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId", "courseId", "folderId" ON "Shortcut" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard('courseId', 'Course', 'folderId', 'Folder');
DROP TRIGGER IF EXISTS carmia_org_guard ON "Course";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId", "folderId", "sourceId" ON "Course" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard('folderId', 'Folder', 'sourceId', 'Course');
DROP TRIGGER IF EXISTS carmia_org_guard ON "Asset";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId", "folderId" ON "Asset" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard('folderId', 'ImageFolder');
DROP TRIGGER IF EXISTS carmia_org_guard ON "ImageFolder";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId", "parentId" ON "ImageFolder" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard('parentId', 'ImageFolder');
DROP TRIGGER IF EXISTS carmia_org_guard ON "ApiToken";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId" ON "ApiToken" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard();
DROP TRIGGER IF EXISTS carmia_org_guard ON "OAuthCode";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId" ON "OAuthCode" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard();
DROP TRIGGER IF EXISTS carmia_org_guard ON "BrandKit";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId" ON "BrandKit" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard();
DROP TRIGGER IF EXISTS carmia_org_guard ON "BlockTemplate";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId" ON "BlockTemplate" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard();
DROP TRIGGER IF EXISTS carmia_org_guard ON "LibraryBank";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId" ON "LibraryBank" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard();
DROP TRIGGER IF EXISTS carmia_org_guard ON "AuditEvent";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId" ON "AuditEvent" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard();
DROP TRIGGER IF EXISTS carmia_org_guard ON "CaptureProfile";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId" ON "CaptureProfile" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard();
DROP TRIGGER IF EXISTS carmia_org_guard ON "CaptureRun";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId" ON "CaptureRun" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard();
DROP TRIGGER IF EXISTS carmia_org_guard ON "Notification";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId" ON "Notification" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard();
DROP TRIGGER IF EXISTS carmia_org_guard ON "FileReview";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId" ON "FileReview" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard();
DROP TRIGGER IF EXISTS carmia_org_guard ON "LtiPlatform";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId" ON "LtiPlatform" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard();
DROP TRIGGER IF EXISTS carmia_org_guard ON "LtiRegistration";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId" ON "LtiRegistration" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard();
DROP TRIGGER IF EXISTS carmia_org_guard ON "ScimGroup";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId" ON "ScimGroup" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard();
DROP TRIGGER IF EXISTS carmia_org_guard ON "ReviewLink";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId", "courseId" ON "ReviewLink" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard('courseId', 'Course');
DROP TRIGGER IF EXISTS carmia_org_guard ON "LivePackage";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId", "courseId" ON "LivePackage" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard('courseId', 'Course');
DROP TRIGGER IF EXISTS carmia_org_guard ON "SurveyResponse";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId", "livePackageId" ON "SurveyResponse" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard('livePackageId', 'LivePackage');
DROP TRIGGER IF EXISTS carmia_org_guard ON "AnswerEvent";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId", "livePackageId" ON "AnswerEvent" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard('livePackageId', 'LivePackage');
DROP TRIGGER IF EXISTS carmia_org_guard ON "LiveSession";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId", "livePackageId", "ltiPlatformId" ON "LiveSession" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard('livePackageId', 'LivePackage', 'ltiPlatformId', 'LtiPlatform');
DROP TRIGGER IF EXISTS carmia_org_guard ON "ReviewRequest";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId", "reviewLinkId" ON "ReviewRequest" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard('reviewLinkId', 'ReviewLink');
DROP TRIGGER IF EXISTS carmia_org_guard ON "ReviewVersion";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId", "reviewLinkId" ON "ReviewVersion" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard('reviewLinkId', 'ReviewLink');
DROP TRIGGER IF EXISTS carmia_org_guard ON "ReviewCompletion";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId", "reviewLinkId" ON "ReviewCompletion" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard('reviewLinkId', 'ReviewLink');
DROP TRIGGER IF EXISTS carmia_org_guard ON "Comment";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId", "courseId", "reviewLinkId", "parentId" ON "Comment" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard('courseId', 'Course', 'reviewLinkId', 'ReviewLink', 'parentId', 'Comment');
DROP TRIGGER IF EXISTS carmia_org_guard ON "CaptureRecipe";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId", "profileId", "folderId" ON "CaptureRecipe" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard('profileId', 'CaptureProfile', 'folderId', 'ImageFolder');
DROP TRIGGER IF EXISTS carmia_org_guard ON "CaptureVersion";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId", "recipeId" ON "CaptureVersion" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard('recipeId', 'CaptureRecipe');
DROP TRIGGER IF EXISTS carmia_org_guard ON "CourseImageUpdate";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId", "runId", "courseId" ON "CourseImageUpdate" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard('runId', 'CaptureRun', 'courseId', 'Course');
DROP TRIGGER IF EXISTS carmia_org_guard ON "CourseSnapshot";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId", "courseId" ON "CourseSnapshot" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard('courseId', 'Course');
DROP TRIGGER IF EXISTS carmia_org_guard ON "SourceFile";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId", "courseId" ON "SourceFile" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard('courseId', 'Course');
DROP TRIGGER IF EXISTS carmia_org_guard ON "DeckPresentation";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId", "courseId" ON "DeckPresentation" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard('courseId', 'Course');
DROP TRIGGER IF EXISTS carmia_org_guard ON "FileReviewVersion";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId", "fileReviewId" ON "FileReviewVersion" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard('fileReviewId', 'FileReview');
DROP TRIGGER IF EXISTS carmia_org_guard ON "FileComment";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId", "fileReviewId", "parentId" ON "FileComment" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard('fileReviewId', 'FileReview', 'parentId', 'FileComment');
DROP TRIGGER IF EXISTS carmia_org_guard ON "CheckpointAnswer";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId", "presentationId" ON "CheckpointAnswer" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard('presentationId', 'DeckPresentation');

-- Gateway OAuth clients (created by an organization's owner) belong to that organization.
ALTER TABLE "OAuthClient" ADD COLUMN IF NOT EXISTS "orgId" TEXT;
UPDATE "OAuthClient" SET "orgId" = 'default' WHERE "secretHash" IS NOT NULL AND "orgId" IS NULL;
