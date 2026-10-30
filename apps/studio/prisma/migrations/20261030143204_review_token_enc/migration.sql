/*
  Warnings:

  - Added the required column `tokenEnc` to the `ReviewLink` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "ReviewLink" ADD COLUMN     "tokenEnc" TEXT NOT NULL;
