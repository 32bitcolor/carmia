/** The kinds of notification, for settings screens. Safe to import anywhere. */
export const NOTIFICATION_KINDS = {
  "image-review": { label: "Images to review", help: "A newer screenshot was brought into a course you own (a screen update or a screenshot refresh)." },
  "recapture-due": { label: "Screens to recapture", help: "Screens in a capture collection you look after haven't been recaptured for the time you chose." },
  "reconnect": { label: "Apps to reconnect", help: "Carmia's server browser was signed out of an app you added or signed in, so its server recaptures are paused until someone signs in again." },
  "server-recapture": { label: "Server recaptures", help: "Carmia's server recaptured a collection you look after, and screens changed or couldn't be reached." },
  "refresh-failed": { label: "Screenshot refresh problems", help: "Some screenshots couldn't be captured (for example, the sign-in stopped working)." },
  "review-comment": { label: "Review comments", help: "Someone commented on, or replied in, a course or a file in review that you own." },
  "review-progress": { label: "Review progress", help: "A reviewer you asked finished reviewing, or a review's due date passed with people still to finish." },
  "backup-failed": { label: "Backup problems", help: "Last night's database backup failed or was skipped for some installs (owners, when the host agent runs backups)." },
  "course-shared": { label: "Courses shared with you", help: "Someone gave you edit or view access to a course." },
} as const;

export type NotificationKind = keyof typeof NOTIFICATION_KINDS;
export const KIND_IDS = Object.keys(NOTIFICATION_KINDS) as NotificationKind[];
