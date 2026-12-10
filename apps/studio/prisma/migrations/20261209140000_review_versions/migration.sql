-- AlterTable
ALTER TABLE "ReviewLink" ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Comment" ADD COLUMN     "reviewVersion" INTEGER;

-- CreateTable
CREATE TABLE "ReviewVersion" (
    "id" TEXT NOT NULL,
    "reviewLinkId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "snapshot" JSONB NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReviewVersion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ReviewVersion_reviewLinkId_number_key" ON "ReviewVersion"("reviewLinkId", "number");

-- AddForeignKey
ALTER TABLE "ReviewVersion" ADD CONSTRAINT "ReviewVersion_reviewLinkId_fkey" FOREIGN KEY ("reviewLinkId") REFERENCES "ReviewLink"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Existing links: their current snapshot becomes version 1 (earlier snapshots were overwritten, so they are gone).
INSERT INTO "ReviewVersion" ("id", "reviewLinkId", "number", "snapshot", "createdById", "createdAt")
SELECT 'rv1_' || "id", "id", 1, "snapshot", "createdById", "updatedAt" FROM "ReviewLink";
