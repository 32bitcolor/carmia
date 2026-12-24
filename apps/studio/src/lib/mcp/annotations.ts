/**
 * What each tool does to its surroundings, for apps that ask before a risky call (MCP tool annotations). Read-only and
 * destructive tools say so where they're registered; the rest is here. An edit that replaces what was there gets no
 * destructive hint, so apps treat it with care, which is right.
 */

/** Only add something: nothing that was there changes. */
const ADDS = new Set([
  "add_blocks", "add_comment", "add_file_comment", "add_file_review_version", "add_image", "add_lesson", "add_source_content", "annotate_image", "apply_translation",
  "capture_from_server", "create_brand_kit", "create_capture_collection", "create_course", "create_folder", "create_library_bank", "create_live_package",
  "create_question_bank", "create_review_link", "create_share_link", "duplicate_block", "duplicate_course", "duplicate_lesson", "import_brand_kit",
  "import_course", "insert_template", "offer_course_to_lms", "recapture_collection_from_server", "recapture_from_server", "request_review", "restore_captures",
  "restore_course", "save_bank_to_library", "save_capture_as_image", "save_capture_draft", "save_snapshot", "save_template", "share_file_for_review",
  "upload_capture_image", "upload_image_from_url", "upload_media_from_url", "use_library_bank",
]);

/** Change something, but nothing is lost: it's put elsewhere, switched back as easily, or the version before is kept. */
const LOSES_NOTHING = new Set([
  "keep_recapture", "mark_notifications_read", "move_block", "move_course", "move_lesson", "publish_capture_draft", "resolve_comment", "resolve_file_comment", "restore_capture_version",
  "set_live_package_options", "set_review_comments", "update_review_link",
]);

/** Saying it twice is the same as saying it once. */
const REPEATABLE = new Set([
  "apply_brand_kit", "mark_notifications_read", "move_course", "organize_images", "publish_capture_draft", "rename_folder", "resolve_comment", "resolve_file_comment", "set_alt_text",
  "set_block_defaults", "set_course_visibility", "set_folder_sharing", "set_live_package_options", "set_review_comments", "set_theme", "share_course", "update_capture",
  "update_capture_collection", "update_course", "update_file_review", "update_format_preset", "update_lesson", "update_share_link",
]);

/** Reach beyond this Carmia: other websites, or people outside it. */
const OUTSIDE = new Set([
  "add_file_review_version", "add_image", "add_source_content", "capture_from_server", "import_brand_kit", "import_course", "recapture_collection_from_server", "recapture_from_server",
  "request_review", "search_images", "share_file_for_review", "upload_capture_image", "upload_image_from_url", "upload_media_from_url",
]);

export interface Hints {
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
  openWorldHint?: boolean;
}

export function annotationsFor(name: string, own: Hints = {}): Hints {
  const openWorldHint = OUTSIDE.has(name);
  if (own.readOnlyHint) return { readOnlyHint: true, openWorldHint };
  return { readOnlyHint: false, ...((ADDS.has(name) || LOSES_NOTHING.has(name)) && { destructiveHint: false }), ...(REPEATABLE.has(name) && { idempotentHint: true }), openWorldHint, ...own };
}

/** Every name above, for the test that they all exist. */
export const annotatedNames = () => new Set([...ADDS, ...LOSES_NOTHING, ...REPEATABLE, ...OUTSIDE]);
