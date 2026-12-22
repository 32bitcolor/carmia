import "server-only";
import { prisma } from "./db";

/** The image library's folders as an indented list, for "Folder" menus. */
export async function folderList(): Promise<{ id: string; label: string; depth: number }[]> {
  const all = await prisma.imageFolder.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, parentId: true } });
  const out: { id: string; label: string; depth: number }[] = [];
  const walk = (parent: string | null, depth: number) => {
    for (const f of all.filter((x) => x.parentId === parent)) (out.push({ id: f.id, label: f.name, depth }), walk(f.id, depth + 1));
  };
  walk(null, 0);
  return out;
}
