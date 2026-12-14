-- Tenant sign-up requests (hosted CourseForge: one install per tenant).
CREATE TYPE "TenantStatus" AS ENUM ('PENDING', 'APPROVED', 'PROVISIONING', 'READY', 'FAILED', 'REJECTED', 'REMOVING', 'REMOVED');
CREATE TABLE "TenantRequest" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "orgName" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "note" TEXT,
    "status" "TenantStatus" NOT NULL DEFAULT 'PENDING',
    "statusHash" TEXT NOT NULL,
    "setupTokenEnc" TEXT,
    "port" INTEGER,
    "error" TEXT,
    "reason" TEXT,
    "ip" TEXT NOT NULL DEFAULT '',
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "readyAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "TenantRequest_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "TenantRequest_slug_key" ON "TenantRequest"("slug");
CREATE UNIQUE INDEX "TenantRequest_statusHash_key" ON "TenantRequest"("statusHash");
CREATE UNIQUE INDEX "TenantRequest_port_key" ON "TenantRequest"("port");
CREATE INDEX "TenantRequest_status_idx" ON "TenantRequest"("status");
CREATE INDEX "TenantRequest_email_idx" ON "TenantRequest"("email");
