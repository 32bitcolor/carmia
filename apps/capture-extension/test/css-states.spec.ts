/** The interaction-state rewrite (:hover → [data-cf-hover] and friends), as text and in a real browser. */
import { expect, test } from "@playwright/test";
import { rewriteSelectorList, rewriteStates, splitSelectors } from "../src/css-states";

test("selector lists get one variant per selector with a state", () => {
  expect(rewriteSelectorList("a:hover")).toBe("a:hover, :is(a[data-cf-hover])");
  expect(rewriteSelectorList(".x, .y:hover > b")).toBe(".x, .y:hover > b, :is(.y[data-cf-hover] > b)");
  expect(rewriteSelectorList(".btn:hover::after")).toBe(".btn:hover::after, .btn[data-cf-hover]::after");
  expect(rewriteSelectorList("::-webkit-scrollbar-thumb:hover")).toBe("::-webkit-scrollbar-thumb:hover"); // can't be an attribute
  expect(rewriteSelectorList(":host(:hover) .a")).toBe(":host(:hover) .a, :host([data-cf-hover]) .a");
  expect(rewriteSelectorList("&:hover")).toBe("&:hover, :is(&[data-cf-hover])");
  expect(rewriteSelectorList("> a:focus-visible")).toBe("> a:focus-visible, > a[data-cf-focus-visible]");
  expect(rewriteSelectorList(":is(.a:hover, .b) .c:not(:focus)")).toBe(":is(.a:hover, .b) .c:not(:focus), :is(:is(.a[data-cf-hover], .b) .c:not([data-cf-focus]))");
  expect(rewriteSelectorList("dialog:modal, [popover]:popover-open")).toBe("dialog:modal, [popover]:popover-open, :is(dialog[data-cf-modal]), :is([popover][data-cf-popover-open])");
  expect(rewriteSelectorList("a:hovered, a:focused")).toBe("a:hovered, a:focused");
  expect(splitSelectors('a[x="1,2"], b:is(c, d)')).toEqual(['a[x="1,2"]', " b:is(c, d)"]);
});

test("whole sheets: nested rules, at-rules, comments and strings", () => {
  const css = `@media (hover: hover) { .a:hover { color: red } }
@supports (display:grid) { @layer l { .b:focus-within > i { x: url(data:image/png;base64,AA==) } } }
.c { color: blue; &:hover { color: green } }
/* .d:hover { } */ .e::before { content: "}:hover{" }
@keyframes k { from { opacity: 0 } to { opacity: 1 } }`;
  const out = rewriteStates(css);
  expect(out).toContain("@media (hover: hover) { .a:hover, :is(.a[data-cf-hover]) {");
  expect(out).toContain(".b:focus-within > i, :is(.b[data-cf-focus-within] > i) {");
  expect(out).toContain("&:hover, :is(&[data-cf-hover]) {");
  expect(out).toContain(" .e::before {");
  expect(out).not.toContain(".d[data-cf-hover]");
  expect(out).toContain('content: "}:hover{"');
  expect(out).toContain("@keyframes k { from { opacity: 0 }");
  expect(rewriteStates(".plain{color:red}")).toBe(".plain{color:red}");
});

test("rewritten sheets parse, keep every rule, and match the attribute", async ({ page }) => {
  const css = rewriteStates(`.a:hover{color:rgb(255,0,0)} .t .b:hover::after{content:"x";color:rgb(0,0,255)}
::-webkit-scrollbar-thumb:hover{background:red} .c{&:hover{color:rgb(0,128,0)}} @media all{.d:hover{color:rgb(1,2,3)}}`);
  await page.setContent(`<style>${css}</style><p class="a" data-cf-hover>a</p><div class="t" data-cf-hover><span class="b" data-cf-hover>b</span></div><p class="c" data-cf-hover>c</p><p class="d" data-cf-hover>d</p><p class="a">plain</p>`);
  const r = await page.evaluate(() => ({
    rules: document.styleSheets[0]!.cssRules.length,
    a: getComputedStyle(document.querySelector(".a")!).color,
    b: getComputedStyle(document.querySelector(".b")!, "::after").color,
    c: getComputedStyle(document.querySelector(".c")!).color,
    d: getComputedStyle(document.querySelector(".d")!).color,
    plain: getComputedStyle(document.querySelectorAll(".a")[1]!).color,
  }));
  expect(r).toEqual({ rules: 5, a: "rgb(255, 0, 0)", b: "rgb(0, 0, 255)", c: "rgb(0, 128, 0)", d: "rgb(1, 2, 3)", plain: "rgb(0, 0, 0)" });
});
