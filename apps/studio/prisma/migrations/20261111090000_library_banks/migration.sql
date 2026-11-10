-- CreateTable
CREATE TABLE "LibraryBank" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "questions" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LibraryBank_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LibraryBank_updatedAt_idx" ON "LibraryBank"("updatedAt");

-- AddForeignKey
ALTER TABLE "LibraryBank" ADD CONSTRAINT "LibraryBank_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

