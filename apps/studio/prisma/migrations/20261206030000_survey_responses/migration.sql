-- CreateTable
CREATE TABLE "SurveyResponse" (
    "id" TEXT NOT NULL,
    "livePackageId" TEXT NOT NULL,
    "session" TEXT NOT NULL,
    "blockId" TEXT NOT NULL,
    "lessonId" TEXT,
    "answers" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SurveyResponse_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SurveyResponse_livePackageId_session_blockId_key" ON "SurveyResponse"("livePackageId", "session", "blockId");

-- CreateIndex
CREATE INDEX "SurveyResponse_livePackageId_blockId_idx" ON "SurveyResponse"("livePackageId", "blockId");

-- AddForeignKey
ALTER TABLE "SurveyResponse" ADD CONSTRAINT "SurveyResponse_livePackageId_fkey" FOREIGN KEY ("livePackageId") REFERENCES "LivePackage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
