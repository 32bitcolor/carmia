/**
 * Up-to-date dates: a small Day.js-compatible format/parse (English), used by the UP_TO_DATE op (to check the
 * date it wraps) and by the player (to rewrite it from the viewer's day). No dependency, so the player stays small.
 *
 * Tokens: YYYY YY · MMMM MMM MM M · DD D Do · dddd ddd dd · HH H hh h · mm m · ss s · A a. Text in [brackets] is literal.
 */

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const TOKEN = /\[([^\]]*)\]|YYYY|YY|MMMM|MMM|MM|M|Do|DD|D|dddd|ddd|dd|HH|H|hh|h|mm|m|ss|s|A|a/g;

const pad = (n: number, w = 2) => String(n).padStart(w, "0");
const ordinal = (n: number) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
};

export function formatDate(d: Date, format: string): string {
  return format.replace(TOKEN, (t, lit: string | undefined) => {
    if (lit !== undefined) return lit;
    const h = d.getHours();
    switch (t) {
      case "YYYY": return String(d.getFullYear());
      case "YY": return pad(d.getFullYear() % 100);
      case "MMMM": return MONTHS[d.getMonth()]!;
      case "MMM": return MONTHS[d.getMonth()]!.slice(0, 3);
      case "MM": return pad(d.getMonth() + 1);
      case "M": return String(d.getMonth() + 1);
      case "Do": return ordinal(d.getDate());
      case "DD": return pad(d.getDate());
      case "D": return String(d.getDate());
      case "dddd": return DAYS[d.getDay()]!;
      case "ddd": return DAYS[d.getDay()]!.slice(0, 3);
      case "dd": return DAYS[d.getDay()]!.slice(0, 2);
      case "HH": return pad(h);
      case "H": return String(h);
      case "hh": return pad(h % 12 || 12);
      case "h": return String(h % 12 || 12);
      case "mm": return pad(d.getMinutes());
      case "m": return String(d.getMinutes());
      case "ss": return pad(d.getSeconds());
      case "s": return String(d.getSeconds());
      case "A": return h < 12 ? "AM" : "PM";
      case "a": return h < 12 ? "am" : "pm";
      default: return t;
    }
  });
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const NAME = (list: string[], n?: number) => list.map((m) => (n ? m.slice(0, n) : m)).join("|");

/** Parse text written in `format` (local time). Missing parts default to today's year, January, the 1st, midnight. */
export function parseDate(text: string, format: string, now = new Date()): Date | null {
  const parts: string[] = [];
  let re = "";
  let last = 0;
  for (const m of format.matchAll(TOKEN)) {
    re += esc(format.slice(last, m.index));
    last = m.index! + m[0].length;
    if (m[1] !== undefined) {
      re += esc(m[1]);
      continue;
    }
    const t = m[0];
    parts.push(t);
    re += {
      YYYY: "(\\d{4})", YY: "(\\d{2})", MMMM: `(${NAME(MONTHS)})`, MMM: `(${NAME(MONTHS, 3)})`, MM: "(\\d{2})", M: "(\\d{1,2})",
      Do: "(\\d{1,2})(?:st|nd|rd|th)", DD: "(\\d{2})", D: "(\\d{1,2})", dddd: `(${NAME(DAYS)})`, ddd: `(${NAME(DAYS, 3)})`, dd: `(${NAME(DAYS, 2)})`,
      HH: "(\\d{2})", H: "(\\d{1,2})", hh: "(\\d{2})", h: "(\\d{1,2})", mm: "(\\d{2})", m: "(\\d{1,2})", ss: "(\\d{2})", s: "(\\d{1,2})", A: "(AM|PM)", a: "(am|pm)",
    }[t]!;
  }
  re += esc(format.slice(last));
  const m = new RegExp(`^\\s*${re}\\s*$`, "i").exec(text);
  if (!m) return null;
  let y = now.getFullYear(), mo = 0, day = 1, h = 0, mi = 0, s = 0;
  let pm: boolean | null = null;
  parts.forEach((t, i) => {
    const v = m[i + 1]!;
    const n = Number(v);
    const month = (list: string[]) => list.findIndex((x) => x.toLowerCase().startsWith(v.toLowerCase()));
    if (t === "YYYY") y = n;
    else if (t === "YY") y = 2000 + n;
    else if (t === "MMMM" || t === "MMM") mo = month(MONTHS);
    else if (t === "MM" || t === "M") mo = n - 1;
    else if (t === "Do" || t === "DD" || t === "D") day = n;
    else if (t === "HH" || t === "H" || t === "hh" || t === "h") h = n;
    else if (t === "mm" || t === "m") mi = n;
    else if (t === "ss" || t === "s") s = n;
    else if (t === "A" || t === "a") pm = v.toLowerCase() === "pm";
  });
  if (pm !== null) h = (h % 12) + (pm ? 12 : 0);
  const d = new Date(y, mo, day, h, mi, s);
  if (d.getMonth() !== mo || d.getDate() !== day) return null; // Feb 30th and the like
  return d;
}

export type DateOffset = { unit: "hour" | "day" | "week" | "month" | "year"; count: number; direction: "past" | "future" };

/** `now` moved by an offset (months and years keep the day of month where it exists). */
export function shiftDate(now: Date, offset?: DateOffset | null): Date {
  const d = new Date(now.getTime());
  if (!offset || !offset.count) return d;
  const n = offset.direction === "past" ? -offset.count : offset.count;
  switch (offset.unit) {
    case "hour": d.setHours(d.getHours() + n); break;
    case "day": d.setDate(d.getDate() + n); break;
    case "week": d.setDate(d.getDate() + 7 * n); break;
    case "month": {
      const day = d.getDate();
      d.setDate(1);
      d.setMonth(d.getMonth() + n);
      d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
      break;
    }
    case "year": d.setFullYear(d.getFullYear() + n); break;
  }
  return d;
}

/** What UP_TO_DATE stores on the wrapping span (OP_ATTRS.upToDate). `of`/`minus`: a range start, `minus` ms before the span `of`. */
export interface DateSpec {
  format: string;
  offset?: DateOffset;
  of?: string;
  minus?: number;
}

/**
 * Rewrite every up-to-date date in a document (and its shadow roots/frames via `each`) for the viewer's day.
 * Pure DOM: the player calls it on a rendered capture, the server on a snapshot.
 */
export function freshenDates(elements: Iterable<Element>, now = new Date()): number {
  const specs: [Element, DateSpec][] = [];
  for (const el of elements) {
    const raw = el.getAttribute("data-cf-date");
    if (!raw) continue;
    try {
      const spec = JSON.parse(raw) as DateSpec;
      if (spec && typeof spec.format === "string") specs.push([el, spec]);
    } catch {
      /* a broken spec: leave the date as captured */
    }
  }
  const at = new Map<string, Date>();
  let n = 0;
  for (const [el, spec] of specs) {
    if (spec.of) continue;
    const d = shiftDate(now, spec.offset);
    at.set(el.getAttribute("data-cf") ?? "", d);
    el.textContent = formatDate(d, spec.format);
    n++;
  }
  for (const [el, spec] of specs) {
    if (!spec.of) continue;
    const end = at.get(spec.of);
    if (!end) continue;
    el.textContent = formatDate(new Date(end.getTime() - (spec.minus ?? 0)), spec.format);
    n++;
  }
  return n;
}
