-- Owners can require two-factor sign-in: off | owners | everyone.
ALTER TABLE "OrgSettings" ADD COLUMN "mfaRequired" TEXT NOT NULL DEFAULT 'off';
