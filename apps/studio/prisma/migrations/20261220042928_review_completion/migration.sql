-- CreateTable
CREATE TABLE "ReviewCompletion" (
    "id" TEXT NOT NULL,
    "reviewLinkId" TEXT NOT NULL,
    "session" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "version" INTEGER NOT NULL,
    "doneAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReviewCompletion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ReviewCompletion_reviewLinkId_session_key" ON "ReviewCompletion"("reviewLinkId", "session");

-- AddForeignKey
ALTER TABLE "ReviewCompletion" ADD CONSTRAINT "ReviewCompletion_reviewLinkId_fkey" FOREIGN KEY ("reviewLinkId") REFERENCES "ReviewLink"("id") ON DELETE CASCADE ON UPDATE CASCADE;
