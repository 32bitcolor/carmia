-- Multi-language publishing: live packages and share links can carry the course's translations.
ALTER TABLE "LivePackage" ADD COLUMN "languages" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "LivePackage" ADD COLUMN "editions" JSONB;
