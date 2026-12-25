-- What AI assistants changed in a course, so a person can undo it.
CREATE TABLE "AssistantChange" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "userId" TEXT,
    "agent" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "change" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "undoneAt" TIMESTAMP(3),
    "undoneById" TEXT,

    CONSTRAINT "AssistantChange_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AssistantChange_courseId_createdAt_idx" ON "AssistantChange"("courseId", "createdAt");
CREATE INDEX "AssistantChange_createdAt_idx" ON "AssistantChange"("createdAt");
CREATE INDEX "AssistantChange_orgId_idx" ON "AssistantChange"("orgId");

ALTER TABLE "AssistantChange" ADD CONSTRAINT "AssistantChange_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AssistantChange" ADD CONSTRAINT "AssistantChange_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AssistantChange" ADD CONSTRAINT "AssistantChange_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- The organization comes from the course, and always matches it.
CREATE TRIGGER carmia_org_guard BEFORE INSERT OR UPDATE OF "orgId", "courseId" ON "AssistantChange" FOR EACH ROW EXECUTE FUNCTION carmia_org_guard('courseId', 'Course');
