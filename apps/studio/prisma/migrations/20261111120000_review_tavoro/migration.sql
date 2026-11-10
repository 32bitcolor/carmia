-- AlterTable
ALTER TABLE "ReviewLink" ADD COLUMN     "tavoroCard" JSONB,
ADD COLUMN     "tavoroSyncPending" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "tavoroSyncedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "ReviewLink_tavoroSyncPending_idx" ON "ReviewLink"("tavoroSyncPending");

