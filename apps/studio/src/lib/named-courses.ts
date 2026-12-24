import "server-only";
import { accessibleCourses } from "./access";
import type { SessionUser } from "./auth";

/** Courses for someone to read about: the ones they can open by name, and how many others there are. */
export interface NamedCourses<T> {
  courses: T[];
  /** Courses this person can't open: their titles are nobody else's business. */
  others: number;
}

/** Sorts lists of courses into those this person may see named, and a count of the rest. */
export async function courseNamer(user: Pick<SessionUser, "id" | "role">) {
  const open = await accessibleCourses(user);
  return <T extends { id: string }>(all: T[]): NamedCourses<T> => {
    const courses = all.filter((c) => open.has(c.id));
    return { courses, others: all.length - courses.length };
  };
}
