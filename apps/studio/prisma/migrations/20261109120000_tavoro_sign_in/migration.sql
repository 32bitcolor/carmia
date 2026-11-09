-- AlterTable
ALTER TABLE "OrgSettings" ADD COLUMN     "tavoroClientId" TEXT,
ADD COLUMN     "tavoroCreateUsers" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "tavoroNewRole" "Role" NOT NULL DEFAULT 'EDITOR',
ADD COLUMN     "tavoroOnly" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "tavoroSecret" BYTEA,
ADD COLUMN     "tavoroSyncError" TEXT,
ADD COLUMN     "tavoroSyncedAt" TIMESTAMP(3),
ADD COLUMN     "tavoroUrl" TEXT,
ADD COLUMN     "tavoroWorkspace" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "tavoroSub" TEXT,
ADD COLUMN     "tavoroSuspended" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE UNIQUE INDEX "User_tavoroSub_key" ON "User"("tavoroSub");

