-- Course source content: reference files and their extracted text.
CREATE TABLE "SourceFile" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "key" TEXT,
    "text" TEXT NOT NULL,
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SourceFile_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "SourceFile_courseId_idx" ON "SourceFile"("courseId");
ALTER TABLE "SourceFile" ADD CONSTRAINT "SourceFile_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;
