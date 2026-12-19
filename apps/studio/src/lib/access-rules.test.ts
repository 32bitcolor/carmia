import { describe, expect, it } from "vitest";
import { courseLevel, folderLevel, type FolderNode } from "./access-rules";

const ada = { id: "ada", role: "EDITOR" as const };
const bo = { id: "bo", role: "EDITOR" as const };
const vi = { id: "vi", role: "VIEWER" as const };
const boss = { id: "boss", role: "OWNER" as const };

const folders = new Map<string, FolderNode>(
  [
    { id: "mine", kind: "PRIVATE", ownerId: "ada", parentId: null, everyone: null, members: [] },
    { id: "mine-sub", kind: "PRIVATE", ownerId: "ada", parentId: "mine", everyone: null, members: [] },
    { id: "team", kind: "TEAM", ownerId: "ada", parentId: null, everyone: null, members: [{ userId: "bo", level: "VIEW" }, { userId: "vi", level: "EDIT" }] },
    { id: "team-sub", kind: "TEAM", ownerId: "bo", parentId: "team", everyone: null, members: [] },
    { id: "all", kind: "TEAM", ownerId: "ada", parentId: null, everyone: "EDIT", members: [] },
  ].map((f) => [f.id, f as FolderNode]),
);
const course = (over: Partial<Parameters<typeof courseLevel>[1]> = {}) => ({ ownerId: "ada", visibility: "PRIVATE" as const, folderId: null, ...over });

describe("course access", () => {
  it("a private course: its owner manages it, nobody else sees it, organization owners manage everything", () => {
    expect(courseLevel(ada, course(), folders)).toBe("manage");
    expect(courseLevel(bo, course(), folders)).toBe("none");
    expect(courseLevel(vi, course(), folders)).toBe("none");
    expect(courseLevel(boss, course(), folders)).toBe("manage");
  });
  it("visible to the organization: editors edit, viewers view", () => {
    expect(courseLevel(bo, course({ visibility: "ORG" }), folders)).toBe("edit");
    expect(courseLevel(vi, course({ visibility: "ORG" }), folders)).toBe("view");
  });
  it("shares grant their level, capped by role", () => {
    expect(courseLevel(bo, course({ share: "VIEW" }), folders)).toBe("view");
    expect(courseLevel(bo, course({ share: "EDIT" }), folders)).toBe("edit");
    expect(courseLevel(vi, course({ share: "EDIT" }), folders)).toBe("view");
  });
  it("private folders don't share anything", () => {
    expect(courseLevel(bo, course({ folderId: "mine-sub" }), folders)).toBe("none");
    expect(folderLevel(bo, folders, "mine")).toBe("none");
    expect(folderLevel(ada, folders, "mine-sub")).toBe("manage");
  });
  it("team folders: members get their level on everything inside, including subfolders", () => {
    expect(courseLevel(bo, course({ folderId: "team" }), folders)).toBe("view");
    expect(courseLevel(bo, course({ folderId: "team-sub" }), folders)).toBe("view"); // sharing is set at the top
    expect(courseLevel(vi, course({ folderId: "team" }), folders)).toBe("view"); // viewers stay viewers
    expect(courseLevel({ id: "zed", role: "EDITOR" }, course({ folderId: "team" }), folders)).toBe("none");
    expect(courseLevel({ id: "zed", role: "EDITOR" }, course({ folderId: "all" }), folders)).toBe("edit");
  });
  it("the best grant wins; a folder manager edits (not manages) someone else's course", () => {
    expect(courseLevel(bo, course({ folderId: "team", share: "EDIT" }), folders)).toBe("edit");
    expect(courseLevel(ada, course({ ownerId: "bo", folderId: "team" }), folders)).toBe("edit");
  });
});
