/** Where the next one goes: `gap` seconds on, or halfway through what's left of a video too short for that. */
export const nextTime = (from: number, gap: number, length?: number) => {
  if (length === undefined || from + gap < length) return from + gap;
  return Math.floor((((from < length ? from : 0) + length) / 2) * 10) / 10;
};
