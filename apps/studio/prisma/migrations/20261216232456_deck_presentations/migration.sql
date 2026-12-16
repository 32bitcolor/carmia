-- CreateTable
CREATE TABLE "DeckPresentation" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "userId" TEXT,
    "slides" INTEGER NOT NULL DEFAULT 0,
    "seen" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "presenterView" BOOLEAN NOT NULL DEFAULT false,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeckPresentation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DeckPresentation_courseId_startedAt_idx" ON "DeckPresentation"("courseId", "startedAt");

-- AddForeignKey
ALTER TABLE "DeckPresentation" ADD CONSTRAINT "DeckPresentation_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeckPresentation" ADD CONSTRAINT "DeckPresentation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
