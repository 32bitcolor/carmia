import "server-only";
import { headers } from "next/headers";
import { clientIpFrom } from "./client-ip";
import { rootPrisma } from "./db";
import { activeOrgId, explicitOrgId } from "./org-context";
import { soleOrg } from "./org";

/** Things owners can see in the audit log. */
export type AuditAction =
  | "auth.sign-in" | "auth.sign-in-failed" | "auth.locked" | "auth.sign-out" | "auth.password-changed" | "auth.password-reset-requested" | "auth.password-reset" | "auth.sessions-revoked"
  | "auth.second-step-failed" | "auth.second-step-locked" | "two-factor.on" | "two-factor.off" | "two-factor.app-added" | "two-factor.app-removed" | "two-factor.passkey-added" | "two-factor.passkey-removed" | "two-factor.app-replaced" | "two-factor.recovery-codes"
  | "member.added" | "member.role-changed" | "member.suspended" | "member.reactivated" | "member.password-reset" | "member.two-factor-reset" | "member.removed" | "member.updated"
  | "course.created" | "course.deleted" | "course.transferred" | "course.exported" | "course.translated" | "course.imported"
  | "course.snapshot" | "course.snapshot-restored" | "course.assistant-change-undone"
  | "course.duplicated" | "course.restored" | "course.purged"
  | "course.shared" | "course.unshared" | "course.visibility" | "course.moved"
  | "folder.created" | "folder.renamed" | "folder.deleted" | "folder.shared"
  | "review-link.created" | "review-link.revoked" | "review-link.comments-off" | "review-link.comments-on" | "review-link.requested" | "file-review.created" | "file-review.version" | "file-review.updated" | "file-review.revoked" | "file-review.deleted" | "source.added" | "source.removed"
  | "tenant.requested" | "tenant.approved" | "tenant.rejected" | "tenant.retried" | "tenant.removed" | "tenant.ready"
  | "org.created" | "org.owner-added" | "org.owner-setup-sent" | "org.suspended" | "org.reactivated"
  | "backup.completed" | "backup.failed"
  | "live-package.created" | "live-package.published" | "live-package.revoked"
  | "share-link.created" | "share-link.deleted" | "share-link.password-set" | "share-link.password-removed"
  | "lti.platform-added" | "lti.platform-removed" | "lti.registration-link" | "lti.link-created"
  | "token.created" | "token.revoked"
  | "template.saved" | "template.deleted"
  | "storyline.uploaded"
  | "library-bank.created" | "library-bank.updated" | "library-bank.deleted"
  | "glossary.saved" | "glossary.deleted" | "course.suggestion-applied"
  | "brand-kit.saved" | "brand-kit.deleted" | "brand.fonts.uploaded" | "brand.fonts.renamed" | "brand.fonts.deleted"
  | "capture.profile-saved" | "capture.profile-deleted" | "capture.taken" | "capture.pages-found" | "capture.crawl-started" | "webcapture.collection-created" | "webcapture.deleted" | "webcapture.collection-deleted" | "webcapture.collection-undeleted" | "webcapture.undeleted" | "webcapture.purged" | "webcapture.edited" | "webcapture.restored" | "webcapture.draft-discarded" | "webcapture.draft-saved" | "webcapture.server-captured" | "webcapture.recaptured" | "webcapture.server-run" | "webcapture.server-schedule" | "webcapture.recapture-kept" | "webcapture.saved-as-image" | "webcapture.courses-updated" | "connection.created" | "connection.updated" | "connection.signed-in" | "connection.deleted" | "connection.sign-in-saved" | "connection.sign-in-removed" | "connection.auto-signed-in" | "connection.sign-ins-deleted" | "images.edited" | "images.deleted" | "images.folder-deleted" | "course.images-signed-off"
  | "settings.changed" | "account.updated"
  | "auth.sso-failed" | "sso.settings-changed" | "scim.token-created" | "scim.token-revoked" | "oauth-client.created" | "oauth-client.deleted";

export const AUDIT_LABELS: Record<AuditAction, string> = {
  "storyline.uploaded": "Uploaded Storyline content",
  "brand.fonts.uploaded": "Uploaded fonts to the font library",
  "brand.fonts.renamed": "Renamed a font family",
  "brand.fonts.deleted": "Deleted a font family",
  // Screenshot recipes, removed in 2.5: nothing writes these any more, but the audit log still shows old entries.
  "capture.profile-saved": "Saved a capture profile",
  "capture.profile-deleted": "Deleted a capture profile",
  "capture.taken": "Captured a screenshot",
  "capture.pages-found": "Found an app's pages",
  "capture.crawl-started": "Started capturing every page of an app",
  "webcapture.collection-created": "Started a capture collection",
  "webcapture.server-captured": "Captured a screen from the server",
  "images.edited": "Edited an image",
  "connection.created": "Added an app connection",
  "connection.updated": "Changed an app connection",
  "connection.signed-in": "Signed in an app connection",
  "connection.deleted": "Deleted an app connection",
  "connection.sign-in-saved": "Saved an app connection's sign-in",
  "connection.sign-in-removed": "Removed an app connection's sign-in",
  "connection.auto-signed-in": "Signed an app connection in with its saved sign-in",
  "connection.sign-ins-deleted": "Deleted every saved app sign-in",
  "webcapture.deleted": "Deleted a captured screen",
  "webcapture.collection-deleted": "Deleted a capture collection",
  "webcapture.collection-undeleted": "Restored a deleted capture collection",
  "webcapture.undeleted": "Restored a deleted screen",
  "webcapture.purged": "Permanently deleted captures",
  "webcapture.edited": "Edited a captured screen (new version)",
  "webcapture.server-run": "Recaptured a collection from the server",
  "webcapture.server-schedule": "Changed when a collection is recaptured from the server",
  "webcapture.recaptured": "Recaptured a screen (waiting to be kept)",
  "webcapture.recapture-kept": "Kept a recaptured screen (new version)",
  "webcapture.courses-updated": "Brought a newer screen version into the courses that use it",
  "webcapture.saved-as-image": "Saved a captured screen to the image library",
  "webcapture.restored": "Restored an earlier version of a captured screen",
  "webcapture.draft-discarded": "Discarded a captured screen's unpublished edits",
  "webcapture.draft-saved": "Staged edits to a captured screen for review",
  "images.deleted": "Deleted images from the library",
  "images.folder-deleted": "Deleted an image folder",
  "course.images-signed-off": "Signed off updated images",
  "auth.sign-in": "Signed in",
  "auth.sign-in-failed": "Failed sign-in",
  "auth.locked": "Sign-in locked (too many attempts)",
  "auth.sign-out": "Signed out",
  "auth.password-changed": "Changed password",
  "auth.password-reset-requested": "Asked for a password reset link",
  "auth.password-reset": "Reset password from an emailed link",
  "auth.sessions-revoked": "Signed out of other sessions",
  "auth.second-step-failed": "Failed two-factor code (the password was right)",
  "auth.second-step-locked": "Two-factor stopped (too many wrong codes after the right password)",
  "two-factor.on": "Turned on two-factor sign-in",
  "two-factor.off": "Turned off two-factor sign-in",
  "two-factor.app-added": "Added an authenticator app",
  "two-factor.app-removed": "Removed the authenticator app",
  "two-factor.passkey-added": "Added a passkey",
  "two-factor.passkey-removed": "Removed a passkey",
  "two-factor.app-replaced": "Changed the authenticator app",
  "two-factor.recovery-codes": "Made new recovery codes",
  "member.added": "Added a member",
  "member.role-changed": "Changed a role",
  "member.suspended": "Suspended a member",
  "member.reactivated": "Reactivated a member",
  "member.password-reset": "Reset a password",
  "member.two-factor-reset": "Reset someone's two-factor sign-in",
  "member.removed": "Removed a member",
  "member.updated": "Edited a member",
  "course.created": "Created a course",
  "course.deleted": "Moved a course to Deleted",
  "course.transferred": "Transferred a course",
  "course.exported": "Exported a course",
  "course.translated": "Imported a translation",
  "glossary.saved": "Saved a translation glossary",
  "glossary.deleted": "Deleted a translation glossary",
  "course.suggestion-applied": "Applied a reviewer's suggested text",
  "course.imported": "Imported a course from a file",
  "course.duplicated": "Duplicated a course",
  "course.restored": "Restored a deleted course",
  "course.purged": "Permanently deleted a course",
  "course.shared": "Shared a course",
  "course.unshared": "Stopped sharing a course",
  "course.visibility": "Changed who can see a course",
  "course.moved": "Moved a course",
  "folder.created": "Created a folder",
  "folder.renamed": "Renamed a folder",
  "folder.deleted": "Deleted a folder",
  "folder.shared": "Changed a team folder's members",
  "review-link.created": "Created a review link",
  "review-link.revoked": "Turned off a review link",
  "review-link.comments-off": "Turned comments off on a review link",
  "review-link.comments-on": "Turned comments on for a review link",
  "review-link.requested": "Asked people to review",
  "file-review.created": "Shared a file for review",
  "file-review.version": "Uploaded a new version of a file in review",
  "file-review.updated": "Changed a file review's settings",
  "file-review.revoked": "Turned off a file review",
  "file-review.deleted": "Deleted a file review",
  "source.added": "Added source content to a course",
  "source.removed": "Removed source content from a course",
  "tenant.requested": "Someone asked for a Carmia",
  "tenant.approved": "Approved a Carmia request",
  "tenant.rejected": "Declined a Carmia request",
  "tenant.retried": "Retried setting up a Carmia",
  "tenant.removed": "Removed a hosted Carmia",
  "tenant.ready": "A hosted Carmia is ready",
  "org.created": "Created the organization",
  "org.suspended": "Suspended the organization",
  "org.reactivated": "Reactivated the organization",
  "org.owner-added": "Added an owner",
  "org.owner-setup-sent": "Sent an owner's setup link",
  "backup.completed": "Nightly backup completed",
  "backup.failed": "Nightly backup had problems",
  "live-package.created": "Created a live package",
  "live-package.published": "Published a live package update",
  "course.snapshot": "Saved a course snapshot",
  "course.snapshot-restored": "Restored a course snapshot",
  "course.assistant-change-undone": "Undid an AI assistant's change",
  "live-package.revoked": "Turned off a live package",
  "share-link.created": "Created a share link",
  "share-link.password-set": "Set a share link's password",
  "share-link.password-removed": "Removed a share link's password",
  "share-link.deleted": "Deleted a share link and its results",
  "lti.platform-added": "Connected an LMS (LTI)",
  "lti.platform-removed": "Disconnected an LMS (LTI)",
  "lti.registration-link": "Made an LMS registration link",
  "lti.link-created": "Published a course for LMSs (LTI)",
  "token.created": "Created an AI token",
  "token.revoked": "Revoked an AI token",
  "template.saved": "Saved a template",
  "template.deleted": "Deleted a template",
  "library-bank.created": "Added a question bank to the library",
  "library-bank.updated": "Updated a library question bank",
  "library-bank.deleted": "Deleted a library question bank",
  "brand-kit.saved": "Saved a brand kit",
  "brand-kit.deleted": "Deleted a brand kit",
  "settings.changed": "Changed organization settings",
  "account.updated": "Updated their profile",
  "auth.sso-failed": "Single sign-on was refused",
  "sso.settings-changed": "Changed single sign-on settings",
  "scim.token-created": "Created a SCIM provisioning token",
  "scim.token-revoked": "Revoked the SCIM provisioning token",
  "oauth-client.created": "Added a gateway client (OAuth)",
  "oauth-client.deleted": "Removed a gateway client (OAuth)",
};

export async function clientIp(): Promise<string> {
  try {
    const h = await headers();
    return clientIpFrom(h);
  } catch {
    return "";
  }
}

/** Record an event. Never throws: auditing must not break the action it records. */
export async function audit(
  actor: { id: string | null; name: string } | null,
  action: AuditAction,
  target?: { type: string; id?: string; label?: string },
  detail?: Record<string, unknown>,
) {
  try {
    // Events before anyone is in an organization (a failed sign-in) go to the install's only organization, if it
    // has just one (self-hosted); on a shared install they're logged to the server console instead.
    let orgId = explicitOrgId();
    if (!orgId) orgId = await activeOrgId().catch(async () => (await soleOrg())?.org.id ?? null);
    if (!orgId) {
      console.info(`[audit] ${action}`, actor?.id ?? "-", target?.label ?? "");
      return;
    }
    await rootPrisma.auditEvent.create({
      data: {
        orgId, actorId: actor?.id, actorName: actor?.name ?? "", action, targetType: target?.type, targetId: target?.id, targetLabel: target?.label?.slice(0, 200), detail: detail as object | undefined, ip: await clientIp() },
    });
  } catch (e) {
    console.error("audit failed", e);
  }
}
