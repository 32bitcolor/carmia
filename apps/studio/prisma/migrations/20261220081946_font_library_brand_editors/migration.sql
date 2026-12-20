-- AlterTable
ALTER TABLE "OrgSettings" ADD COLUMN     "brandEditors" TEXT NOT NULL DEFAULT 'everyone';

-- CreateTable
CREATE TABLE "FontFamily" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "fallback" TEXT NOT NULL DEFAULT 'sans',
    "faces" JSONB NOT NULL DEFAULT '[]',
    "licenseConfirmedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FontFamily_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FontFamily_name_idx" ON "FontFamily"("name");

-- AddForeignKey
ALTER TABLE "FontFamily" ADD CONSTRAINT "FontFamily_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
