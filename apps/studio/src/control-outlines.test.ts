import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { contrast } from "@carmia/design";
import { expect, test } from "vitest";

const src = import.meta.dirname;
const color = (name: string) => new RegExp(`--color-${name}: (#[0-9a-f]{6})`).exec(readFileSync(join(src, "app/globals.css"), "utf8"))![1]!;

test("form field outlines reach 3:1 on the panel and the canvas (WCAG 1.4.11)", () => {
  for (const on of ["panel", "canvas"]) expect(contrast(color("control"), color(on)), on).toBeGreaterThanOrEqual(3);
});

// "border-line" is for cards and dividers (1.2:1). A field drawn with it has an outline many people can't see.
test("no form field is outlined with the divider color", () => {
  const found: string[] = [];
  for (const f of readdirSync(src, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".tsx"))) {
    const text = readFileSync(join(src, f), "utf8");
    // Class lists shared by several fields, and the ones written on the field itself.
    for (const m of text.matchAll(/const (?:input|inputCls|field|select|cell) = "([^"]*)"/g)) if (/\bborder-line\b/.test(m[1]!)) found.push(`${f}: ${m[0].slice(0, 40)}`);
    for (const m of text.matchAll(/<(?:input|select|textarea|RichField)\b[^<]*?className=(?:"([^"]*)"|\{`([^`]*)`\})/g)) if (/\bborder-line\b/.test(m[1] ?? m[2] ?? "")) found.push(`${f}: ${m[0].slice(0, 60)}`);
    // A field inside a box that carries the outline.
    for (const m of text.matchAll(/className="([^"]*\bfocus-within:(?:ring|border)[^"]*)"/g)) if (/\bborder-line\b/.test(m[1]!)) found.push(`${f}: ${m[1]!.slice(0, 60)}`);
  }
  expect(found).toEqual([]);
});
