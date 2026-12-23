-- Lookups and cascades that scanned the whole table: comment threads, a review link's comments, the collections of an app
-- connection, an LMS's sessions, shortcuts to a course or folder, a person's courses, an OAuth client's tokens and codes.
CREATE INDEX "Comment_reviewLinkId_idx" ON "Comment"("reviewLinkId");
CREATE INDEX "Comment_parentId_idx" ON "Comment"("parentId");
CREATE INDEX "FileComment_parentId_idx" ON "FileComment"("parentId");
CREATE INDEX "WebCaptureCollection_appConnectionId_idx" ON "WebCaptureCollection"("appConnectionId");
CREATE INDEX "LiveSession_ltiPlatformId_idx" ON "LiveSession"("ltiPlatformId");
CREATE INDEX "Shortcut_courseId_idx" ON "Shortcut"("courseId");
CREATE INDEX "Shortcut_folderId_idx" ON "Shortcut"("folderId");
CREATE INDEX "Course_ownerId_idx" ON "Course"("ownerId");
CREATE INDEX "ApiToken_clientId_idx" ON "ApiToken"("clientId");
CREATE INDEX "OAuthCode_clientId_idx" ON "OAuthCode"("clientId");
