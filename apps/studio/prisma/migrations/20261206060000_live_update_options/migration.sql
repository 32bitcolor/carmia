-- AlterTable
ALTER TABLE "LivePackage" ADD COLUMN     "notifyUpdates" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "resetOnUpdate" BOOLEAN NOT NULL DEFAULT false;

