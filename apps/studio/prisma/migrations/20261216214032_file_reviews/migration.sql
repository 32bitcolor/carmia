-- CreateTable
CREATE TABLE "FileReview" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "tokenEnc" TEXT NOT NULL,
    "passwordHash" TEXT,
    "expiresAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "commentsOff" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "ownerId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "FileReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FileReviewVersion" (
    "id" TEXT NOT NULL,
    "fileReviewId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FileReviewVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FileComment" (
    "id" TEXT NOT NULL,
    "fileReviewId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "parentId" TEXT,
    "timecode" DOUBLE PRECISION,
    "page" INTEGER,
    "x" DOUBLE PRECISION,
    "y" DOUBLE PRECISION,
    "authorName" TEXT NOT NULL,
    "authorEmail" TEXT,
    "userId" TEXT,
    "body" TEXT NOT NULL,
    "status" "CommentStatus" NOT NULL DEFAULT 'OPEN',
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FileComment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FileReview_tokenHash_key" ON "FileReview"("tokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "FileReviewVersion_key_key" ON "FileReviewVersion"("key");

-- CreateIndex
CREATE UNIQUE INDEX "FileReviewVersion_fileReviewId_number_key" ON "FileReviewVersion"("fileReviewId", "number");

-- CreateIndex
CREATE INDEX "FileComment_fileReviewId_status_idx" ON "FileComment"("fileReviewId", "status");

-- AddForeignKey
ALTER TABLE "FileReview" ADD CONSTRAINT "FileReview_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FileReviewVersion" ADD CONSTRAINT "FileReviewVersion_fileReviewId_fkey" FOREIGN KEY ("fileReviewId") REFERENCES "FileReview"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FileComment" ADD CONSTRAINT "FileComment_fileReviewId_fkey" FOREIGN KEY ("fileReviewId") REFERENCES "FileReview"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FileComment" ADD CONSTRAINT "FileComment_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "FileComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
