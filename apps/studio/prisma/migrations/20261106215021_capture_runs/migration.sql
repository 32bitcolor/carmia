-- AlterTable
ALTER TABLE "CaptureVersion" ADD COLUMN     "ignoreRects" JSONB NOT NULL DEFAULT '[]';

-- CreateTable
CREATE TABLE "CaptureRun" (
    "id" TEXT NOT NULL,
    "startedById" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'running',
    "threshold" DOUBLE PRECISION NOT NULL DEFAULT 0.001,
    "scope" JSONB NOT NULL DEFAULT '{}',
    "results" JSONB NOT NULL DEFAULT '[]',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "CaptureRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CourseImageUpdate" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "recipeId" TEXT NOT NULL,
    "recipeName" TEXT NOT NULL,
    "fromSrc" TEXT NOT NULL,
    "toSrc" TEXT NOT NULL,
    "places" JSONB NOT NULL DEFAULT '[]',
    "status" TEXT NOT NULL DEFAULT 'pending',
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CourseImageUpdate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CourseImageUpdate_courseId_status_idx" ON "CourseImageUpdate"("courseId", "status");

-- AddForeignKey
ALTER TABLE "CaptureRun" ADD CONSTRAINT "CaptureRun_startedById_fkey" FOREIGN KEY ("startedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourseImageUpdate" ADD CONSTRAINT "CourseImageUpdate_runId_fkey" FOREIGN KEY ("runId") REFERENCES "CaptureRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourseImageUpdate" ADD CONSTRAINT "CourseImageUpdate_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
