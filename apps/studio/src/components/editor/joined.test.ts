import { expect, test } from "vitest";
import { joined } from "./joined";
import { nextTime } from "./panels/next-time";

test("two items' words become one", () => {
  expect(joined("<p>Alarm</p>", "<p>off</p>")).toBe("<p>Alarmoff</p>");
  expect(joined("<p>Alarm\u00a0</p>", "<p>off</p>")).toBe("<p>Alarm off</p>");
  expect(joined("<p>Alarm&nbsp;</p>", '<p style="text-align: center"><strong>off</strong></p><p>Then</p>')).toBe("<p>Alarm <strong>off</strong></p><p>Then</p>");
  expect(joined("", "<p>off</p>")).toBe("<p>off</p>");
  expect(joined("<p>Alarm</p>", "")).toBe("<p>Alarm</p>");
  expect(joined("<ul><li>a</li></ul>", "<p>b</p>")).toBe("<ul><li>a</li></ul><p>b</p>");
});

test("the next moment in a video stays inside it", () => {
  expect(nextTime(5, 30)).toBe(35);
  expect(nextTime(5, 30, 120)).toBe(35);
  expect(nextTime(5, 30, 6)).toBe(5.5);
  expect(nextTime(40, 30, 6)).toBe(3);
  expect(nextTime(6, 0, 6)).toBe(3);
});
