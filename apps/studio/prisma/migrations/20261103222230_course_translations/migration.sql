-- AlterTable
ALTER TABLE "Course" ADD COLUMN     "locale" TEXT NOT NULL DEFAULT 'en',
ADD COLUMN     "sourceId" TEXT;

-- CreateIndex
CREATE INDEX "Course_sourceId_idx" ON "Course"("sourceId");

-- AddForeignKey
ALTER TABLE "Course" ADD CONSTRAINT "Course_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "Course"("id") ON DELETE SET NULL ON UPDATE CASCADE;
