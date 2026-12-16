/** The kinds of notification, for settings screens. Safe to import anywhere. */
export const NOTIFICATION_KINDS = {
  "image-review": { label: "Images to review", help: "A screenshot refresh updated images in a course you own." },
  "refresh-failed": { label: "Screenshot refresh problems", help: "Some screenshots couldn't be captured (for example, the sign-in stopped working)." },
  "review-comment": { label: "Review comments", help: "Someone commented on, or replied in, a course or a file in review that you own." },
  "review-progress": { label: "Review progress", help: "A reviewer you asked finished reviewing, or a review's due date passed with people still to finish." },
  "backup-failed": { label: "Backup problems", help: "Last night's database backup failed or was skipped for some installs (owners, when the host agent runs backups)." },
  "tenant-request": { label: "CourseForge requests", help: "Someone asked for a CourseForge of their own, or setting one up failed (owners, when sign-up is on)." },
  "course-shared": { label: "Courses shared with you", help: "Someone gave you edit or view access to a course." },
} as const;

export type NotificationKind = keyof typeof NOTIFICATION_KINDS;
export const KIND_IDS = Object.keys(NOTIFICATION_KINDS) as NotificationKind[];
