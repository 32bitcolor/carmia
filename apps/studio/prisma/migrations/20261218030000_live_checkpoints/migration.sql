-- Live deck checkpoints: the audience answers a knowledge check on their phones while a deck is presented.
ALTER TABLE "DeckPresentation" ADD COLUMN "code" TEXT,
ADD COLUMN "liveBlockId" TEXT,
ADD COLUMN "liveRevealed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "checkpoints" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN "endedAt" TIMESTAMP(3);
CREATE UNIQUE INDEX "DeckPresentation_code_key" ON "DeckPresentation"("code");

CREATE TABLE "CheckpointAnswer" (
    "id" TEXT NOT NULL,
    "presentationId" TEXT NOT NULL,
    "blockId" TEXT NOT NULL,
    "voter" TEXT NOT NULL,
    "choiceIds" TEXT[],
    "correct" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CheckpointAnswer_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CheckpointAnswer_presentationId_blockId_voter_key" ON "CheckpointAnswer"("presentationId", "blockId", "voter");
CREATE INDEX "CheckpointAnswer_presentationId_blockId_idx" ON "CheckpointAnswer"("presentationId", "blockId");
ALTER TABLE "CheckpointAnswer" ADD CONSTRAINT "CheckpointAnswer_presentationId_fkey" FOREIGN KEY ("presentationId") REFERENCES "DeckPresentation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
