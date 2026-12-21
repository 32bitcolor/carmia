import { describe, expect, it } from "vitest";
import { capitalize, timeAgo } from "./format";

const now = Date.UTC(2026, 11, 20, 12, 0, 0);
const before = (seconds: number) => new Date(now - seconds * 1000);

describe("timeAgo", () => {
  it("counts up from just now to days, then shows the date", () => {
    expect(timeAgo(before(5), now)).toBe("just now");
    expect(timeAgo(before(5 * 60 + 30), now)).toBe("5 min ago");
    expect(timeAgo(before(3 * 3600), now)).toBe("3 h ago");
    expect(timeAgo(before(30 * 3600), now)).toBe("yesterday");
    expect(timeAgo(before(4 * 86400), now)).toBe("4 days ago");
    expect(timeAgo(new Date(Date.UTC(2026, 0, 15, 12)), now)).toBe("Jan 15, 2026");
  });
  it("takes ISO strings, says never for no date, and treats the future as now", () => {
    expect(timeAgo(before(120).toISOString(), now)).toBe("2 min ago");
    expect(timeAgo(null, now)).toBe("never");
    expect(timeAgo(new Date(now + 60_000), now)).toBe("just now");
  });
  it("capitalizes for table cells", () => {
    expect(capitalize(timeAgo(undefined, now))).toBe("Never");
  });
});
