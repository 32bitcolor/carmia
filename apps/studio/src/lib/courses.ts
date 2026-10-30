import "server-only";
import { createDocState } from "@courseforge/collab";
import { Course, type CourseInput } from "@courseforge/schema";
import { prisma } from "./db";

/** Create a course row and its initial document (validated). Returns the new id. */
export async function createCourse(ownerId: string, input: Omit<CourseInput, "id"> & { id?: string }): Promise<string> {
  // Validate before touching the database so a bad payload leaves nothing behind.
  Course.parse({ ...input, id: "pending" });
  const row = await prisma.course.create({ data: { title: input.title, ownerId, yjsState: new Uint8Array() } });
  try {
    const state = createDocState({ ...input, id: row.id } as CourseInput);
    await prisma.course.update({ where: { id: row.id }, data: { yjsState: new Uint8Array(state) } });
  } catch (e) {
    await prisma.course.delete({ where: { id: row.id } });
    throw e;
  }
  return row.id;
}
