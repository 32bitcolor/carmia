-- Server recapture: optional saved sign-in per app connection (org switch, off by default).
ALTER TABLE "OrgSettings" ADD COLUMN "serverRecaptureSignIn" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "AppConnection" ADD COLUMN "credentials" BYTEA,
  ADD COLUMN "credentialsAt" TIMESTAMP(3),
  ADD COLUMN "credentialsById" TEXT,
  ADD COLUMN "autoSignedInAt" TIMESTAMP(3);
