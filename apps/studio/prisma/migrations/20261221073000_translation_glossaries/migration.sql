-- Translation glossaries: per-organization term lists (approved translations, terms never translated).
CREATE TABLE "TranslationGlossary" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sourceLocale" TEXT NOT NULL DEFAULT 'en',
    "entries" JSONB NOT NULL DEFAULT '[]',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TranslationGlossary_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "TranslationGlossary_orgId_idx" ON "TranslationGlossary"("orgId");

ALTER TABLE "TranslationGlossary" ADD CONSTRAINT "TranslationGlossary_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TranslationGlossary" ADD CONSTRAINT "TranslationGlossary_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hosted organizations: every row belongs to an organization (filled in from the session when not given).
DROP TRIGGER IF EXISTS carmia_org_guard ON "TranslationGlossary";
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId" ON "TranslationGlossary" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard();
