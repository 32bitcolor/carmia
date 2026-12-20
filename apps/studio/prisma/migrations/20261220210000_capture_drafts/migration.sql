-- The capture editor's autosaved draft (one per capture): ops on top of version draftBase.
-- WebCapture keeps its org guard trigger; these columns reference no per-organization table.
-- AlterTable
ALTER TABLE "WebCapture" ADD COLUMN     "draftBase" INTEGER,
ADD COLUMN     "draftById" TEXT,
ADD COLUMN     "draftOps" JSONB,
ADD COLUMN     "draftUpdatedAt" TIMESTAMP(3);

-- AddForeignKey
ALTER TABLE "WebCapture" ADD CONSTRAINT "WebCapture_draftById_fkey" FOREIGN KEY ("draftById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

