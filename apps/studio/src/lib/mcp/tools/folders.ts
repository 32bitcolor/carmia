import { z } from "zod";
import * as library from "../../library-ops";
import { type ToolContext, editorUrl, ok } from "../shared";

export function registerFolderTools({ user, tool, assertCourse }: ToolContext) {
  /* ------------------------------------------------- folders, sharing, library */

  // The same operations as the Courses page (lib/library-ops), so the same rules apply.
  const GrantArg = z.enum(["edit", "view"]);
  const grant = (l: "edit" | "view") => (l === "edit" ? ("EDIT" as const) : ("VIEW" as const));
  const lower = (l: string | null | undefined) => (l ? l.toLowerCase() : null);

  tool("list_folders", { title: "List folders", description: "Folders you can see: your private folders and the team folders you belong to, with your level on each, how many courses and subfolders each holds, and its parent. Use the ids with create_folder, move_course and set_folder_sharing.", annotations: { readOnlyHint: true } }, async () => ok(await library.listFolders(user)));

  tool(
    "create_folder",
    { title: "Create folder", description: "Create a folder. kind 'private' is yours alone; 'team' can be shared with colleagues (set_folder_sharing). Pass parent_id for a subfolder (it takes its parent's kind).", inputSchema: { name: z.string().min(1).max(80), kind: z.enum(["private", "team"]).default("private"), parent_id: z.string().optional() } },
    async ({ name, kind, parent_id }: { name: string; kind: "private" | "team"; parent_id?: string }) => {
      const f = await library.createFolder(user, { name, kind: kind === "team" ? "TEAM" : "PRIVATE", parentId: parent_id });
      return ok({ id: f.id, name: f.name, kind: f.kind.toLowerCase() });
    },
  );

  tool(
    "rename_folder",
    { title: "Rename folder", description: "Rename a folder. Only its owner (or an organization owner) can.", inputSchema: { folder_id: z.string(), name: z.string().min(1).max(80) } },
    async ({ folder_id, name }: { folder_id: string; name: string }) => ok(await library.renameFolder(user, folder_id, name)),
  );

  tool(
    "delete_folder",
    { title: "Delete folder", description: "Delete a folder. Nothing inside is lost: its courses and subfolders move up to the folder above (at the top, courses return to their owners' My courses). Only the folder's owner (or an organization owner) can. Confirm with the user first.", inputSchema: { folder_id: z.string() }, annotations: { destructiveHint: true } },
    async ({ folder_id }: { folder_id: string }) => ok(await library.deleteFolder(user, folder_id), "Folder deleted; its contents moved up."),
  );

  tool(
    "move_course",
    { title: "Move course", description: "Move a course into a folder, or to 'My courses' with folder_id omitted/null. A course can only go in its owner's private folders or a team folder you can add to. Needs manage access (the owner, or an organization owner). list_folders gives the ids.", inputSchema: { course_id: z.string(), folder_id: z.string().nullable().optional() } },
    async ({ course_id, folder_id }: { course_id: string; folder_id?: string | null }) => {
      await assertCourse(course_id, "manage");
      return ok(await library.moveCourse(user, course_id, folder_id ?? null), folder_id ? "Moved." : "Moved to My courses.");
    },
  );

  tool("list_members", { title: "List members", description: "Active members of the organization (id, name, email, role): who a course or folder can be shared with.", annotations: { readOnlyHint: true } }, async () => ok(await library.listMembers()));

  tool(
    "get_course_sharing",
    { title: "Get course sharing", description: "Who can open a course: its owner, whether everyone in the organization can, the people it is shared with (edit or view), and any team folder that grants access.", inputSchema: { course_id: z.string() }, annotations: { readOnlyHint: true } },
    async ({ course_id }: { course_id: string }) => {
      await assertCourse(course_id);
      const s = await library.courseSharing(user, course_id);
      return ok({ title: s.title, owner: s.owner, visibility: s.visibility === "ORG" ? "everyone" : "private", shared_with: s.shares.map((x) => ({ user_id: x.userId, name: x.name, email: x.email, level: lower(x.level) })), team_folder: s.folder && { id: s.folder.id, name: s.folder.name, members: s.folder.members, everyone: lower(s.folder.everyone) }, can_manage: s.canManage });
    },
  );

  tool(
    "share_course",
    { title: "Share course", description: "Share a course with one person at 'edit' or 'view', or stop sharing it with 'none'. They are notified. Needs manage access. list_members gives user ids.", inputSchema: { course_id: z.string(), user_id: z.string(), level: z.enum(["edit", "view", "none"]) } },
    async ({ course_id, user_id, level }: { course_id: string; user_id: string; level: "edit" | "view" | "none" }) => {
      await assertCourse(course_id, "manage");
      const r = await library.shareCourse(user, course_id, user_id, level === "none" ? null : grant(level));
      return ok({ course: r.title, person: r.person, level }, level === "none" ? "No longer shared." : "Shared.");
    },
  );

  tool(
    "set_course_visibility",
    { title: "Set course visibility", description: "'private': only the owner, the people it is shared with and its team folder. 'everyone': everyone in the organization (editors edit, viewers view). Needs manage access. Confirm with the user before making a course visible to everyone.", inputSchema: { course_id: z.string(), visibility: z.enum(["private", "everyone"]) } },
    async ({ course_id, visibility }: { course_id: string; visibility: "private" | "everyone" }) => {
      await assertCourse(course_id, "manage");
      const r = await library.setVisibility(user, course_id, visibility === "everyone" ? "ORG" : "PRIVATE");
      return ok({ course: r.title, visibility });
    },
  );

  tool(
    "get_folder_sharing",
    { title: "Get folder sharing", description: "Who a team folder is shared with (set on the top-level team folder; subfolders inherit it).", inputSchema: { folder_id: z.string() }, annotations: { readOnlyHint: true } },
    async ({ folder_id }: { folder_id: string }) => {
      const s = await library.folderSharing(user, folder_id);
      return ok({ name: s.name, owner: { id: s.ownerId, name: s.ownerName }, everyone: lower(s.everyone), members: s.members.map((m) => ({ user_id: m.userId, name: m.name, email: m.email, level: lower(m.level) })), can_manage: s.canManage });
    },
  );

  tool(
    "set_folder_sharing",
    { title: "Set folder sharing", description: "Replace who a team folder is shared with: 'everyone' (edit, view, or null for nobody-by-default) and the full list of people with a level. This REPLACES the existing list, so call get_folder_sharing first and send the whole intended list. Only the folder's owner (or an organization owner) can.", inputSchema: { folder_id: z.string(), everyone: GrantArg.nullable().default(null), members: z.array(z.object({ user_id: z.string(), level: GrantArg })).default([]) } },
    async ({ folder_id, everyone, members }: { folder_id: string; everyone: "edit" | "view" | null; members: { user_id: string; level: "edit" | "view" }[] }) =>
      ok(await library.setFolderSharing(user, folder_id, { everyone: everyone ? grant(everyone) : null, members: members.map((m) => ({ userId: m.user_id, level: grant(m.level) })) })),
  );

  tool(
    "duplicate_course",
    { title: "Duplicate course", description: "Copy a course (lessons, blocks, theme, question banks, glossary). The copy is yours and private, in the same folder when you can add to it. Review links, comments, live packages and sharing aren't copied. Needs view access.", inputSchema: { course_id: z.string() } },
    async ({ course_id }: { course_id: string }) => {
      await assertCourse(course_id);
      const r = await library.duplicateCourse(user, course_id);
      return ok({ id: r.id, title: r.title, editor_url: editorUrl(r.id) });
    },
  );

  tool(
    "restore_course",
    { title: "Restore course", description: "Bring a deleted course back from Deleted (within 30 days of deletion), to the folder it was in. Only its owner or an organization owner can.", inputSchema: { course_id: z.string() } },
    async ({ course_id }: { course_id: string }) => {
      const r = await library.restoreCourse(user, course_id);
      return ok({ restored: course_id, title: r.title, editor_url: editorUrl(course_id) });
    },
  );


}
