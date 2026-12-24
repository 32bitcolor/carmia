"use client";

import { Loader2, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

type Course = { id: string; title: string; places?: number };
interface ScreenCourses {
  version: number;
  outdated: { key: string; name: string; version: number; courses: Course[] }[];
  courses: Course[];
  /** How many more there are that this person can't open. */
  others: number;
}
type Result = { version: number; images: number; courses: (Course & { places: number })[]; skipped: Course[]; othersSkipped: number };

/** “A”, “B” and 2 more; courses the person can't open are "2 you can't open". */
const list = (cs: Course[], others = 0) => {
  const names = cs.slice(0, 3).map((c) => `“${c.title}”`);
  if (cs.length > 3) names.push(`${cs.length - 3} more`);
  if (others) names.push(cs.length ? `${others} you can't open` : others === 1 ? "A course you can't open" : `${others} courses you can't open`);
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
};

/**
 * On a screen's page: courses still showing an older version of it (from Save as image), with one button that
 * brings them all up to date. Each course's owner then reviews the new image and signs off (Image updates).
 */
export function ScreenInCourses({ captureId, status }: { captureId: string; status: ScreenCourses }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<Result | null>(null);
  if (!done && !status.courses.length && !status.others) return null;

  async function update() {
    setBusy(true);
    setError("");
    const r = await fetch(`/api/captures/${captureId}/courses`, { method: "POST" }).catch(() => null);
    const d = (await r?.json().catch(() => null)) as (Result & { error?: string }) | null;
    setBusy(false);
    if (!r?.ok || !d) return setError(d?.error ?? "That didn't work. Try again.");
    setDone(d);
  }

  if (done)
    return (
      <div role="status" className="space-y-1.5 rounded-xl border border-line bg-white px-4 py-3 text-sm shadow-sm">
        <p>
          <span className="font-semibold">{done.courses.length ? `Updated ${done.courses.length} course${done.courses.length === 1 ? "" : "s"} to version ${done.version} of this screen.` : "No course needed updating."}</span>{" "}
          {done.courses.length > 0 && "Each course shows the new image now; its owner reviews it and signs off before the course is published to an LMS or a live package again."}
        </p>
        {done.courses.length > 0 && (
          <ul className="flex flex-wrap gap-x-4 gap-y-1">
            {done.courses.map((c) => (
              <li key={c.id}>
                <Link href={`/courses/${c.id}?images=review`} className="underline underline-offset-2">
                  Review in “{c.title}”
                </Link>
              </li>
            ))}
          </ul>
        )}
        {(done.skipped.length > 0 || done.othersSkipped > 0) && <p className="text-ink-3">Not changed, because you can&apos;t edit them: {list(done.skipped, done.othersSkipped)}. Ask their owners, or an organization owner, to update them.</p>}
      </div>
    );

  const n = status.courses.length + status.others;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent/40 bg-white px-4 py-3 text-sm shadow-sm">
      <p>
        <span className="font-semibold">
          {n === 1 ? "A course shows" : `${n} courses show`} an older version of this screen.
        </span>{" "}
        {list(status.courses, status.others)} {n === 1 ? "uses" : "use"} an image saved from version {Math.min(...status.outdated.map((o) => o.version)) || 1}; this screen is at version {status.version}.{!status.courses.length && " Ask an organization owner to update them."}
      </p>
      <div className="flex items-center gap-2">
        {error && (
          <span role="alert" className="text-red-700">
            {error}
          </span>
        )}
        {status.courses.length > 0 && (
          <button type="button" className="btn-primary h-9" disabled={busy} onClick={update}>
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <RefreshCw className="size-4" aria-hidden="true" />} Update {status.courses.length === 1 ? "course" : `${status.courses.length} courses`}
          </button>
        )}
      </div>
    </div>
  );
}
