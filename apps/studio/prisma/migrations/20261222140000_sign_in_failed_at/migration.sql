-- When a connection's saved sign-in last failed (stops automatic retries that could lock the account).
ALTER TABLE "AppConnection" ADD COLUMN "signInFailedAt" TIMESTAMP(3);
