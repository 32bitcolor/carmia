-- CreateTable
CREATE TABLE "LiveSession" (
    "id" TEXT NOT NULL,
    "livePackageId" TEXT NOT NULL,
    "session" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'incomplete',
    "progress" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "score" INTEGER,
    "version" INTEGER NOT NULL DEFAULT 1,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "LiveSession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LiveSession_livePackageId_status_idx" ON "LiveSession"("livePackageId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "LiveSession_livePackageId_session_key" ON "LiveSession"("livePackageId", "session");

-- AddForeignKey
ALTER TABLE "LiveSession" ADD CONSTRAINT "LiveSession_livePackageId_fkey" FOREIGN KEY ("livePackageId") REFERENCES "LivePackage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

