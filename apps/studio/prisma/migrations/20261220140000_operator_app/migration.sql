-- Organizations are created and managed only by the hosted service's private operator app (apps/operator),
-- through /api/internal/orgs: the studio has no sign-up form and no operator role any more.
-- Idempotent.

-- The public sign-up requests and their status enum.
DROP TABLE IF EXISTS "TenantRequest";
DROP TYPE IF EXISTS "TenantStatus";

-- The in-app operator flag.
ALTER TABLE "User" DROP COLUMN IF EXISTS "operator";

-- Password links: "reset" (Forgot password?) or "setup" (a new organization's first owner choosing a password).
ALTER TABLE "PasswordReset" ADD COLUMN IF NOT EXISTS "kind" TEXT NOT NULL DEFAULT 'reset';
