import { describe, expect, it } from "vitest";
import { describeSchedule, isDue, lastSlot, nextSlot, wallClock } from "./schedule";

const daily = { schedule: "daily", scheduleHour: 6, scheduleDay: 1 };
const weekly = { schedule: "weekly", scheduleHour: 6, scheduleDay: 1 }; // Mondays

describe("refresh schedules", () => {
  it("reads wall-clock time in a time zone", () => {
    // 2026-11-07 12:00Z is 06:00 in Chicago (CST, UTC-6).
    expect(new Date(wallClock(new Date("2026-11-07T12:00:00Z"), "America/Chicago")).toISOString()).toBe("2026-11-07T06:00:00.000Z");
    expect(wallClock(new Date("2026-11-07T12:00:00Z"), "Not/AZone")).toBe(Date.parse("2026-11-07T12:00:00Z"));
  });
  it("finds the last and next daily slot", () => {
    const now = new Date("2026-11-07T05:30:00Z");
    expect(new Date(lastSlot(now, "UTC", daily)!).toISOString()).toBe("2026-11-06T06:00:00.000Z");
    expect(new Date(nextSlot(now, "UTC", daily)!).toISOString()).toBe("2026-11-07T06:00:00.000Z");
  });
  it("finds the last weekly slot on the right weekday", () => {
    // 2026-11-07 is a Saturday; the last Monday 06:00 is 2026-11-02.
    expect(new Date(lastSlot(new Date("2026-11-07T10:00:00Z"), "UTC", weekly)!).toISOString()).toBe("2026-11-02T06:00:00.000Z");
    expect(new Date(lastSlot(new Date("2026-11-09T06:00:00Z"), "UTC", weekly)!).toISOString()).toBe("2026-11-09T06:00:00.000Z");
  });
  it("is due once per slot, and not right after the schedule is set", () => {
    const set = new Date("2026-11-07T07:00:00Z");
    expect(isDue(new Date("2026-11-07T07:01:00Z"), "UTC", daily, set)).toBe(false);
    expect(isDue(new Date("2026-11-08T05:59:00Z"), "UTC", daily, set)).toBe(false);
    expect(isDue(new Date("2026-11-08T06:00:00Z"), "UTC", daily, set)).toBe(true);
    expect(isDue(new Date("2026-11-08T06:05:00Z"), "UTC", daily, new Date("2026-11-08T06:00:30Z"))).toBe(false);
    expect(isDue(new Date(), "UTC", { ...daily, schedule: "off" }, null)).toBe(false);
  });
  it("uses the organisation's time zone", () => {
    // 06:00 in Chicago is 12:00Z in November.
    const set = new Date("2026-11-07T00:00:00Z");
    expect(isDue(new Date("2026-11-07T11:59:00Z"), "America/Chicago", daily, set)).toBe(false);
    expect(isDue(new Date("2026-11-07T12:00:00Z"), "America/Chicago", daily, set)).toBe(true);
  });
  it("describes schedules", () => {
    expect(describeSchedule(daily)).toBe("Daily at 06:00");
    expect(describeSchedule(weekly)).toBe("Mondays at 06:00");
    expect(describeSchedule({ ...daily, schedule: "off" })).toBe("Off");
  });
});
