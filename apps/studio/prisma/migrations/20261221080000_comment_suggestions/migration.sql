-- Reviewer text suggestions on comments (applied with a click).
ALTER TABLE "Comment" ADD COLUMN "suggestion" JSONB;
ALTER TABLE "Comment" ADD COLUMN "appliedAt" TIMESTAMP(3);
