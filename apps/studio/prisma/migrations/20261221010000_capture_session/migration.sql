-- Carmia Capture 0.4 (capture sessions): screenshot captures, simulations (groups) and step text written while
-- capturing, and the organization's capture domain allowlist and blocklist.
--
-- Only columns are added. The org guard triggers on "WebCapture" (20261220202733_web_captures) fire on "orgId" and
-- "collectionId" and need no change; "OrgSettings" is keyed by the organization id itself (org-scope-map: "org-id").

-- AlterTable
ALTER TABLE "WebCapture" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'web',
ADD COLUMN "groupKey" TEXT NOT NULL DEFAULT '',
ADD COLUMN "groupName" TEXT NOT NULL DEFAULT '',
ADD COLUMN "stepText" TEXT NOT NULL DEFAULT '',
ADD COLUMN "stepType" TEXT NOT NULL DEFAULT 'tooltip';

-- AlterTable
ALTER TABLE "OrgSettings" ADD COLUMN "captureAllowDomains" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "captureBlockDomains" TEXT[] DEFAULT ARRAY[]::TEXT[];
