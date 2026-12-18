ALTER TABLE "OrgSettings" ADD COLUMN "formatPresets" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN "presetEditors" TEXT NOT NULL DEFAULT 'everyone';
