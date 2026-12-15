-- Share links (Rise's Quick Share): a live package with standard 'web', an optional guestbook, an expected audience and an expiry.
ALTER TABLE "LivePackage" ADD COLUMN "guestbook" TEXT NOT NULL DEFAULT 'off';
ALTER TABLE "LivePackage" ADD COLUMN "expectedAudience" INTEGER;
ALTER TABLE "LivePackage" ADD COLUMN "expiresAt" TIMESTAMP(3);
ALTER TABLE "LiveSession" ADD COLUMN "guestName" TEXT;
ALTER TABLE "LiveSession" ADD COLUMN "guestEmail" TEXT;
