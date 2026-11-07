/**
 * Schedule maths for refresh runs (daily or weekly at an hour, in the organisation's time zone).
 * Works in "wall-clock milliseconds": a local date and time written as if it were UTC, which
 * makes "today at 06:00" simple arithmetic. Safe to import anywhere.
 */

export type Schedule = { schedule: string; scheduleHour: number; scheduleDay: number };

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** The wall-clock time of an instant in a time zone (falls back to UTC for an unknown zone). */
export function wallClock(at: Date, timeZone: string): number {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" }).formatToParts(at);
  } catch {
    return at.getTime();
  }
  const n = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return Date.UTC(n("year"), n("month") - 1, n("day"), n("hour") % 24, n("minute"), n("second"));
}

export function isTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** The most recent scheduled moment at or before `now` (wall-clock ms), or null when the schedule is off. */
export function lastSlot(now: Date, timeZone: string, s: Schedule): number | null {
  if (s.schedule !== "daily" && s.schedule !== "weekly") return null;
  const wall = wallClock(now, timeZone);
  let slot = Math.floor(wall / DAY) * DAY + s.scheduleHour * HOUR;
  if (slot > wall) slot -= DAY;
  if (s.schedule === "weekly") while (new Date(slot).getUTCDay() !== s.scheduleDay) slot -= DAY;
  return slot;
}

/** The next scheduled moment after `now` (wall-clock ms), or null when off. */
export function nextSlot(now: Date, timeZone: string, s: Schedule): number | null {
  const last = lastSlot(now, timeZone, s);
  return last === null ? null : last + (s.schedule === "weekly" ? 7 : 1) * DAY;
}

/** Is a run due: has a scheduled moment passed since the last scheduled run (or since the schedule was set)? */
export function isDue(now: Date, timeZone: string, s: Schedule, lastScheduledAt: Date | null): boolean {
  const slot = lastSlot(now, timeZone, s);
  if (slot === null) return false;
  return !lastScheduledAt || wallClock(lastScheduledAt, timeZone) < slot;
}

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const hourLabel = (h: number) => `${String(h).padStart(2, "0")}:00`;

/** "Daily at 06:00" / "Mondays at 06:00" / "Off". */
export function describeSchedule(s: Schedule): string {
  if (s.schedule === "daily") return `Daily at ${hourLabel(s.scheduleHour)}`;
  if (s.schedule === "weekly") return `${WEEKDAYS[s.scheduleDay]}s at ${hourLabel(s.scheduleHour)}`;
  return "Off";
}

/** A wall-clock time as "Mon 9 Nov, 06:00". */
export function formatWall(ms: number): string {
  return new Date(ms).toLocaleString("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}
