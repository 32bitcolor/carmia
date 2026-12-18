-- Question analytics: every submitted knowledge-check / quiz answer from a live package or share link.
CREATE TABLE "AnswerEvent" (
    "id" TEXT NOT NULL,
    "livePackageId" TEXT NOT NULL,
    "session" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "blockId" TEXT,
    "lessonId" TEXT,
    "correct" BOOLEAN NOT NULL,
    "attempt" INTEGER NOT NULL,
    "prompt" TEXT NOT NULL,
    "response" TEXT NOT NULL,
    "confidence" INTEGER,
    "latencyMs" INTEGER,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AnswerEvent_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AnswerEvent_livePackageId_questionId_idx" ON "AnswerEvent"("livePackageId", "questionId");
CREATE INDEX "AnswerEvent_livePackageId_session_questionId_idx" ON "AnswerEvent"("livePackageId", "session", "questionId");
ALTER TABLE "AnswerEvent" ADD CONSTRAINT "AnswerEvent_livePackageId_fkey" FOREIGN KEY ("livePackageId") REFERENCES "LivePackage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
