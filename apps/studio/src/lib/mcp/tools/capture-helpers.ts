import "server-only";
import type { SessionUser } from "../../auth";
import { PUBLIC_URL } from "../../public-url";
import { fail } from "../shared";

/** Links, permissions and help text shared by the capture tools and the capture-editing tools. */
export function captureHelpers(user: Pick<SessionUser, "id" | "role">) {
  const mayDelete = (createdById: string) => user.role === "OWNER" || createdById === user.id;
  const noViewers = () => (user.role === "VIEWER" ? fail("Your role is Viewer: you can look at captures but not change them.") : null);
  const captureUrl = (collectionId: string, captureId?: string) => `${PUBLIC_URL}/captures/${collectionId}${captureId ? `/${captureId}` : ""}`;
  const CAPTURES_HELP =
    "Screens are captured in the person's own Chrome with the Carmia Capture extension (help: /help/web-captures), or, if the organization connected the app to Carmia's server (list_app_connections), by address with capture_from_server. If you can operate their Chrome (Claude in Chrome) and the extension is installed and connected, open the collection's capture_link, select \"Start capturing\" (the tab opens the app with a capture bar at the bottom), then use the app: every click captures the screen before it and marks what was clicked; Alt+Shift+C captures without clicking (an open menu), and Shift+click captures and marks an element without clicking it; select Finish on the bar when done (the captures are already saved). If the page is still loading when you click, the bar holds the click until it has loaded, captures, then hands the click on. The first time a site is captured, Chrome may ask the person to grant Carmia Capture access to it (a \"Grant site access\" tab): they must allow it themselves. Otherwise give the person the capture_link. To keep screens current when the app changes, recapture them: open a screen's recapture_link (or the collection's recapture_all_link), select \"Start recapturing\", make the page look the way the screen did, select Recapture on the bar (or Alt+Shift+C), then Finish. Each new screen keeps the old one's edits where their elements are found again, and waits to be compared: check it with get_recapture, then keep_recapture or discard_recapture (or let the person compare in Carmia). If the organization has server recapture on and the collection has a signed-in app connection, recapture_from_server recaptures a screen by its address without Chrome (screens reached by clicking come back without the click). To use a screen in a course, save_capture_as_image puts it in the image library and returns a Media object for a block's image. After a screen changes (an edit or a kept recapture), update_capture_courses brings the courses that use it up to date (each course's owner signs off).";
  const captureLink = (collectionId: string) => `${PUBLIC_URL}/captures/${collectionId}/capture`;
  return { mayDelete, noViewers, captureUrl, CAPTURES_HELP, captureLink };
}
