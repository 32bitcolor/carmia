-- Disconnecting an LMS switches it off instead of deleting it: learners are recognized by its id, so reconnecting
-- brings back their progress and grade columns.
ALTER TABLE "LtiPlatform" ADD COLUMN "disconnectedAt" TIMESTAMP(3);
