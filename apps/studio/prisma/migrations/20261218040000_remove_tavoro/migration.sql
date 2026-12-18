-- DropIndex
DROP INDEX "ReviewLink_tavoroSyncPending_idx";

-- DropIndex
DROP INDEX "User_tavoroSub_key";

-- AlterTable
ALTER TABLE "OrgSettings" DROP COLUMN "tavoroClientId",
DROP COLUMN "tavoroCreateUsers",
DROP COLUMN "tavoroNewRole",
DROP COLUMN "tavoroOnly",
DROP COLUMN "tavoroRoles",
DROP COLUMN "tavoroSecret",
DROP COLUMN "tavoroSyncError",
DROP COLUMN "tavoroSyncedAt",
DROP COLUMN "tavoroUrl",
DROP COLUMN "tavoroWorkspace";

-- AlterTable
ALTER TABLE "ReviewLink" DROP COLUMN "tavoroCard",
DROP COLUMN "tavoroSyncPending",
DROP COLUMN "tavoroSyncedAt";

-- AlterTable
ALTER TABLE "User" DROP COLUMN "tavoroSub",
DROP COLUMN "tavoroSuspended";

