/**
 * Feature switches.
 *
 * Screen capture (capture profiles, screenshot recipes, refresh and crawl runs, their MCP tools and
 * the scheduler's screenshot refreshes) is pulled until it works reliably. Its code and data stay;
 * FEATURE_SCREEN_CAPTURE=1 turns it back on. CI sets it so the feature stays tested.
 */
export const screenCaptureEnabled = () => process.env.FEATURE_SCREEN_CAPTURE === "1";

/** MCP tools that only exist while screen capture is on. */
export const CAPTURE_TOOLS = new Set([
  "list_capture_profiles",
  "capture_screenshot",
  "recapture_screenshot",
  "refresh_screenshots",
  "discover_pages",
  "capture_all_pages",
  "inspect_page",
  "get_refresh_report",
]);
