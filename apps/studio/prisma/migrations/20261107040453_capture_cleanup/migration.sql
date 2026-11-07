-- AlterTable
ALTER TABLE "CaptureProfile" ADD COLUMN     "cleanup" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "hideSelectors" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "hideWords" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "CaptureRecipe" ADD COLUMN     "hide" JSONB NOT NULL DEFAULT '[]';
