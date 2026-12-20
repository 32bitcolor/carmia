import { describe, expect, it } from "vitest";
import { applyOps, findMatches, outline, outlineText, parseHtml, resolveAnchor, roundTrip, type CaptureOp } from "./server";
import { applyOpsToDocument, isCaptureOp, parseOps, videoEmbed } from "./apply";
import { formatDate, parseDate, shiftDate, freshenDates } from "./dates";
import { hoverRewrite, setDecls, normalizeColor } from "./css";
import { renderCapture, OP_CSS } from "./render";
import { CaptureTree } from "./dom";

const SHA_A = "a".repeat(64);
const SHA_B = "b".repeat(64);
const frame = (inner: string) => inner.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

const PAGE = `<!DOCTYPE html><html data-cf="1"><head data-cf="2"><style data-cf="3">.btn:hover{color:#ff0000} .x{background:#FF0000;border-color:rgb(255, 0, 0)} #f00{color:blue} .u{fill:url(#f00)}</style></head><body data-cf="4">\
<header data-cf="5"><img data-cf="6" src="cf-asset:${SHA_A}" srcset="cf-asset:${SHA_A} 2x" alt="Acme logo"><nav data-cf="7"><a data-cf="8" href="/users">Users</a><a data-cf="9" href="mailto:jane@acme.com" title="Mail Jane">Jane Doe</a></nav></header>\
<main data-cf="10"><h1 data-cf="11">Users <small data-cf="12">(42)</small></h1>\
<p data-cf="13" style="color: #ff0000; margin: 0">Hello <b data-cf="14">Jane Doe</b>, last login Dec 5, 2026.</p>\
<label data-cf="15" for="em">Email</label><input data-cf="16" id="em" value="jane@acme.com" placeholder="you@example.com"><textarea data-cf="17">Notes about Jane</textarea>\
<button data-cf="18" class="btn">Add user</button><div data-cf="19" style="position:fixed;inset:0" class="modal-backdrop"></div>\
<x-card data-cf="20"><template shadowrootmode="open"><style data-cf="21">:host{display:block}</style><span data-cf="22">Shadow Jane</span></template><i data-cf="23">light</i></x-card>\
<iframe data-cf="24" srcdoc="${frame(`<html data-cf="25"><head data-cf="26"></head><body data-cf="27"><p data-cf="28">Frame &amp; Jane</p></body></html>`)}"></iframe>\
<ul data-cf="29"><li data-cf="30">One</li><li data-cf="31">Two</li></ul>\
<picture data-cf="32"><source data-cf="33" srcset="cf-asset:${SHA_A}" type="image/webp"><img data-cf="34" src="cf-asset:${SHA_A}"></picture>\
<div data-cf="35">Range Dec 1, 2026 – Dec 7, 2026</div>\
</main></body></html>`;

const apply = (ops: CaptureOp[], html = PAGE) => applyOps(html, ops);
const doc = (html: string) => parseHtml(html);
const el = (html: string, id: string) => new CaptureTree(doc(html)).get(id);

/** Applying the ops twice gives the same document as once. */
function idempotent(ops: CaptureOp[]) {
  const once = apply(ops);
  const twice = apply(ops, once.html);
  expect(twice.html).toBe(once.html);
  return once;
}

describe("round trip", () => {
  it("serializes a capture faithfully: data-cf, srcdoc frames, declarative shadow DOM, entities", () => {
    const out = roundTrip(PAGE);
    expect(out).toContain(`<template shadowrootmode="open"><style data-cf="21">:host{display:block}</style><span data-cf="22">Shadow Jane</span></template>`);
    expect(out).toContain("Frame &amp;amp; Jane"); // the srcdoc attribute keeps its escaping
    expect(roundTrip(out)).toBe(out);
    expect(applyOps(PAGE, []).html).toBe(PAGE);
  });
  it("finds ids inside shadow roots and frames", () => {
    const tree = new CaptureTree(doc(PAGE));
    expect(tree.get("22")?.textContent).toBe("Shadow Jane");
    expect(tree.get("28")?.textContent).toBe("Frame & Jane");
  });
});

describe("validation", () => {
  it("accepts every op kind and refuses malformed ones", () => {
    expect(isCaptureOp({ op: "TEXT", id: "1", text: "x" })).toBe(true);
    expect(isCaptureOp({ op: "TEXT", id: "1" })).toBe(false);
    expect(isCaptureOp({ op: "NOPE", id: "1" })).toBe(false);
    expect(isCaptureOp({ op: "FIND_REPLACE", kind: "text", find: "", replace: "x" })).toBe(false);
    expect(parseOps([{ op: "HIDE", id: "1", hidden: true }, { op: "HIDE", id: "1" }]).errors).toEqual(["ops[1]: not a valid HIDE (see the CaptureOp types)."]);
    expect(parseOps("x").errors.length).toBe(1);
  });
  it("skips ops whose id doesn't resolve, and keeps going", () => {
    const r = apply([{ op: "HIDE", id: "nope", hidden: true }, { op: "HIDE", id: "18", hidden: true }, { op: "TEXT", id: "gone", text: "x" }]);
    expect(r.skipped).toEqual([0, 2]);
    expect(el(r.html, "18")?.hasAttribute("data-cf-hidden")).toBe(true);
  });
  it("skips ops on elements an earlier op deleted", () => {
    const r = apply([{ op: "DELETE", id: "10" }, { op: "TEXT", id: "14", text: "x" }]);
    expect(r.skipped).toEqual([1]);
  });
  it("reports why an op was skipped", () => {
    const reasons: string[] = [];
    applyOpsToDocument(doc(PAGE), [{ op: "DELETE", id: "4" }, { op: "IMAGE", id: "6", sha256: "zz", mime: "image/png" }], { onSkip: (_i, r) => reasons.push(r) });
    expect(reasons).toEqual(["the page's root can't be deleted", "sha256 must be 64 hex characters"]);
  });
});

describe("TEXT", () => {
  it("replaces an element's own text and keeps its child elements", () => {
    const r = idempotent([{ op: "TEXT", id: "11", text: "Members " }]);
    expect(el(r.html, "11")?.textContent).toBe("Members (42)");
    expect(el(r.html, "12")).not.toBeNull();
  });
  it("sets input values and placeholders, and textarea text", () => {
    const r = idempotent([{ op: "TEXT", id: "16", text: "a@b.co" }, { op: "TEXT", id: "16", text: "Type", field: "placeholder" }, { op: "TEXT", id: "17", text: "None" }]);
    expect(el(r.html, "16")?.getAttribute("value")).toBe("a@b.co");
    expect(el(r.html, "16")?.getAttribute("placeholder")).toBe("Type");
    expect(el(r.html, "17")?.textContent).toBe("None");
  });
  it("edits inside shadow roots and srcdoc frames", () => {
    const r = idempotent([{ op: "TEXT", id: "22", text: "Shadow Sam" }, { op: "TEXT", id: "28", text: "Frame <Sam>" }]);
    expect(r.html).toContain(`<span data-cf="22">Shadow Sam</span>`);
    expect(el(r.html, "28")?.textContent).toBe("Frame <Sam>");
    expect(r.html).toContain("Frame &amp;lt;Sam&amp;gt;");
  });
});

describe("HTML", () => {
  it("replaces inner HTML, sanitized, with fresh ids, keeping free ids from the markup", () => {
    const ops: CaptureOp[] = [{ op: "HTML", id: "13", html: `Hi <b data-cf="14">Sam</b> <em onclick="alert(1)">now</em><script>alert(1)</script><iframe src="https://x"></iframe><a href="javascript:alert(1)">x</a>` }];
    const r = idempotent(ops);
    const p = el(r.html, "13")!;
    expect(p.innerHTML).not.toMatch(/script|onclick|iframe|javascript/);
    expect(el(r.html, "14")?.textContent).toBe("Sam");
    expect(p.querySelector("em")?.getAttribute("data-cf")).toBe("13-h1");
  });
});

describe("STYLE and ATTR", () => {
  it("sets and removes inline properties, including custom properties", () => {
    const r = idempotent([{ op: "STYLE", id: "13", set: [{ property: "color", value: "#123456" }, { property: "margin", value: null }, { property: "--brand", value: "red" }] }]);
    expect(el(r.html, "13")?.getAttribute("style")).toBe("color: #123456; --brand: red");
  });
  it("refuses unsafe CSS", () => {
    expect(apply([{ op: "STYLE", id: "13", set: [{ property: "background", value: "url(https://evil.test/x.png)" }] }]).skipped).toEqual([0]);
    expect(apply([{ op: "STYLE", id: "13", set: [{ property: "color", value: "red; } body { display:none" }] }]).skipped).toEqual([0]);
    expect(apply([{ op: "STYLE", id: "13", set: [{ property: "background", value: `url("cf-asset:${SHA_B}")` }] }]).skipped).toEqual([]);
  });
  it("sets attributes but never handlers, data-cf or script URLs", () => {
    const r = idempotent([{ op: "ATTR", id: "8", set: [{ name: "href", value: "/groups" }, { name: "title", value: "Groups" }] }]);
    expect(el(r.html, "8")?.getAttribute("href")).toBe("/groups");
    for (const bad of [{ name: "onclick", value: "x" }, { name: "data-cf", value: "9" }, { name: "href", value: " javascript:alert(1)" }, { name: "srcdoc", value: "<p>" }])
      expect(apply([{ op: "ATTR", id: "8", set: [bad] }]).skipped, bad.name).toEqual([0]);
  });
});

describe("HIDE, BLUR, OVERLAY", () => {
  it("mark the element, keep its content, and undo", () => {
    const r = idempotent([{ op: "HIDE", id: "14", hidden: true }, { op: "BLUR", id: "16", px: 99 }, { op: "OVERLAY", id: "19", on: true }]);
    expect(el(r.html, "14")?.getAttribute("data-cf-hidden")).toBe("");
    expect(el(r.html, "14")?.textContent).toBe("Jane Doe");
    expect(el(r.html, "16")?.getAttribute("data-cf-blur")).toBe("30");
    expect(el(r.html, "19")?.hasAttribute("data-cf-passthrough")).toBe(true);
    const back = apply([{ op: "HIDE", id: "14", hidden: false }, { op: "BLUR", id: "16", px: 0 }, { op: "OVERLAY", id: "19", on: false }], r.html);
    expect(back.html).toBe(PAGE);
  });
});

describe("REDACT", () => {
  it("rewrites text, values and labeling attributes for good", () => {
    const r = idempotent([{ op: "REDACT", id: "10" }]);
    expect(el(r.html, "10")!.outerHTML).not.toMatch(/Jane|acme|Notes/i);
    expect(el(r.html, "14")?.textContent).toBe("Xxxx Xxx");
    expect(el(r.html, "16")?.getAttribute("value")).toBe("xxxx@xxxx.xxx");
    expect(el(r.html, "16")?.getAttribute("placeholder")).toBe("xxx@xxxxxxx.xxx");
    expect(el(r.html, "28")?.textContent).toBe("Xxxxx & Xxxx");
    expect(el(r.html, "21")?.textContent).toBe(":host{display:block}"); // CSS untouched
    expect(el(r.html, "10")?.hasAttribute("data-cf-redacted")).toBe(true);
  });
  it("redacts mailto links and titles", () => {
    const r = apply([{ op: "REDACT", id: "9" }]);
    expect(el(r.html, "9")?.getAttribute("href")).toBe("mailto:xxxx@xxxx.xxx");
    expect(el(r.html, "9")?.getAttribute("title")).toBe("Xxxx Xxxx");
  });
});

describe("DELETE and DUPLICATE", () => {
  it("deletes for good, but never the page's root", () => {
    const r = idempotent([{ op: "DELETE", id: "13" }]);
    expect(r.html).not.toContain("Jane Doe</b>");
    expect(apply([{ op: "DELETE", id: "1" }]).skipped).toEqual([0]);
  });
  it("duplicates with deterministic fresh ids, once", () => {
    const r = idempotent([{ op: "DUPLICATE", id: "29", newId: "29-d1" }]);
    const copy = el(r.html, "29-d1")!;
    expect(copy.previousElementSibling?.getAttribute("data-cf")).toBe("29");
    expect(Array.from(copy.querySelectorAll("li")).map((l) => l.getAttribute("data-cf"))).toEqual(["29-d1-1", "29-d1-2"]);
    expect(apply([{ op: "DUPLICATE", id: "29", newId: "29-d1" }]).html).toBe(r.html);
  });
  it("duplicates shadow roots and frames with their edits", () => {
    const r = apply([{ op: "TEXT", id: "28", text: "Edited" }, { op: "DUPLICATE", id: "24", newId: "24-d1" }, { op: "DUPLICATE", id: "20", newId: "20-d1" }]);
    expect(r.skipped).toEqual([]);
    const tree = new CaptureTree(doc(r.html));
    expect(tree.get("24-d1-4")?.textContent).toBe("Edited");
    expect(tree.get("20-d1-2")?.textContent).toBe("Shadow Jane");
    const ids = tree.elements().map((e) => e.getAttribute("data-cf")).filter(Boolean);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("IMAGE and BACKGROUND", () => {
  it("points an image at an asset and clears srcset, including <picture> sources", () => {
    const r = idempotent([{ op: "IMAGE", id: "6", sha256: SHA_B, mime: "image/png" }, { op: "IMAGE", id: "34", sha256: SHA_B, mime: "image/png" }]);
    expect(el(r.html, "6")?.getAttribute("src")).toBe(`cf-asset:${SHA_B}`);
    expect(el(r.html, "6")?.hasAttribute("srcset")).toBe(false);
    expect(el(r.html, "33")?.getAttribute("srcset")).toBe(`cf-asset:${SHA_B}`);
    expect(apply([{ op: "IMAGE", id: "13", sha256: SHA_B, mime: "image/png" }]).skipped).toEqual([0]);
  });
  it("sets and removes a background", () => {
    const r = idempotent([{ op: "BACKGROUND", id: "5", sha256: SHA_B, position: "center", size: "cover", repeat: "no-repeat" }]);
    expect(el(r.html, "5")?.getAttribute("style")).toBe(`background-image: url("cf-asset:${SHA_B}"); background-position: center; background-size: cover; background-repeat: no-repeat`);
    expect(el(apply([{ op: "BACKGROUND", id: "5", sha256: null }], r.html).html, "5")?.getAttribute("style")).toBe("background-image: none");
  });
  it("writes and finds the asset route form in a rendered document, by itself", () => {
    const d = doc(renderCapture(PAGE, { assetUrl: (s) => `/api/captures/assets/${s}` }));
    const r = applyOpsToDocument(d, [{ op: "IMAGE", id: "34", sha256: SHA_B, mime: "image/png" }, { op: "FIND_REPLACE", kind: "image", find: SHA_A, replace: SHA_B }, { op: "BACKGROUND", id: "5", sha256: SHA_B }]);
    expect(r.skipped).toEqual([]);
    const t = new CaptureTree(d);
    expect(t.get("34")?.getAttribute("src")).toBe(`/api/captures/assets/${SHA_B}`);
    expect(t.get("6")?.getAttribute("srcset")).toBe(`/api/captures/assets/${SHA_B} 2x`);
    expect(t.get("5")?.getAttribute("style")).toContain(`url("/api/captures/assets/${SHA_B}")`);
    expect(d.documentElement.outerHTML).not.toContain(SHA_A);
  });
  it("gives new nodes the same ids in a rendered document as on the server", () => {
    const ops: CaptureOp[] = [{ op: "INSERT", id: "18", position: "after", html: "<p>a<b>b</b></p>" }, { op: "DUPLICATE", id: "29", newId: "29-d1" }, { op: "EMBED", id: "13", position: "after", url: "https://youtu.be/dQw4w9WgXcQ" }, { op: "HTML", id: "11", html: "<i>x</i>" }];
    const server = new CaptureTree(doc(apply(ops).html)).elements().map((e) => e.getAttribute("data-cf")).filter(Boolean);
    const d = doc(renderCapture(PAGE, { assetUrl: (s) => `/a/${s}` }));
    applyOpsToDocument(d, ops);
    expect(new CaptureTree(d).elements().map((e) => e.getAttribute("data-cf")).filter(Boolean)).toEqual(server);
  });
  it("writes asset URLs in a rendered (live) document", () => {
    const d = doc(PAGE);
    applyOpsToDocument(d, [{ op: "IMAGE", id: "6", sha256: SHA_B, mime: "image/png" }], { assetUrl: (s) => `/api/captures/assets/${s}` });
    expect(new CaptureTree(d).get("6")?.getAttribute("src")).toBe(`/api/captures/assets/${SHA_B}`);
  });
});

describe("INSERT and EMBED", () => {
  it("inserts sanitized markup in every position with fresh ids", () => {
    const r = apply([
      { op: "INSERT", id: "18", position: "before", html: `<span>A</span>` },
      { op: "INSERT", id: "18", position: "after", html: `<span>B</span><form><input></form><script>x</script>` },
      { op: "INSERT", id: "29", position: "prepend", html: `<li>Zero</li>` },
      { op: "INSERT", id: "29", position: "append", html: `<li>Three</li>` },
    ]);
    expect(r.skipped).toEqual([]);
    expect(el(r.html, "18")?.previousElementSibling?.outerHTML).toBe(`<span data-cf="18-i1">A</span>`);
    expect(el(r.html, "18")?.nextElementSibling?.outerHTML).toBe(`<span data-cf="18-i2">B</span>`);
    expect(r.html).not.toMatch(/<form|<script/);
    expect(Array.from(el(r.html, "29")!.children).map((c) => c.textContent)).toEqual(["Zero", "One", "Two", "Three"]);
    expect(apply([{ op: "INSERT", id: "4", position: "after", html: "<p>x</p>" }]).skipped).toEqual([0]);
    expect(apply([{ op: "INSERT", id: "18", position: "after", html: "<script>x</script>" }]).skipped).toEqual([0]);
  });
  it("recognizes video links", () => {
    expect(videoEmbed("https://www.youtube.com/watch?v=dQw4w9WgXcQ")?.src).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
    expect(videoEmbed("https://youtu.be/dQw4w9WgXcQ")?.provider).toBe("youtube");
    expect(videoEmbed("https://vimeo.com/123456789")?.src).toBe("https://player.vimeo.com/video/123456789");
    expect(videoEmbed("https://www.loom.com/share/abcdef123456")?.src).toBe("https://www.loom.com/embed/abcdef123456");
    expect(videoEmbed("https://acme.wistia.com/medias/abc123xyz")?.src).toBe("https://fast.wistia.net/embed/iframe/abc123xyz");
    expect(videoEmbed("https://share.vidyard.com/watch/AbCdEf123")?.src).toBe("https://play.vidyard.com/AbCdEf123");
    expect(videoEmbed("javascript:alert(1)")).toBeNull();
    expect(videoEmbed("https://evil.test/watch?v=abc")).toBeNull();
  });
  it("embeds a placeholder (no frame in the capture)", () => {
    const r = apply([{ op: "EMBED", id: "13", position: "after", url: "https://youtu.be/dQw4w9WgXcQ" }]);
    const box = el(r.html, "13-v1")!;
    expect(box.getAttribute("data-cf-embed")).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
    expect(box.querySelector("iframe")).toBeNull();
    expect(apply([{ op: "EMBED", id: "13", position: "after", url: "https://evil.test/v" }]).skipped).toEqual([0]);
  });
});

describe("FIND_REPLACE", () => {
  it("replaces text everywhere: text, values, alt/title/placeholder, mailto, shadow roots, frames", () => {
    const r = idempotent([{ op: "FIND_REPLACE", kind: "text", find: "jane", replace: "Sam" }]);
    expect(r.html).not.toMatch(/jane/i);
    expect(el(r.html, "16")?.getAttribute("value")).toBe("Sam@acme.com");
    expect(el(r.html, "9")?.getAttribute("href")).toBe("mailto:Sam@acme.com");
    expect(el(r.html, "22")?.textContent).toBe("Shadow Sam");
    expect(el(r.html, "28")?.textContent).toBe("Frame & Sam");
  });
  it("respects match case and whole word", () => {
    const r = apply([{ op: "FIND_REPLACE", kind: "text", find: "Use", replace: "X", matchCase: true, wholeWord: true }]);
    expect(el(r.html, "11")?.textContent).toBe("Users (42)");
    const w = apply([{ op: "FIND_REPLACE", kind: "text", find: "One", replace: "1", wholeWord: true }]);
    expect(el(w.html, "30")?.textContent).toBe("1");
  });
  it("replaces images by asset", () => {
    const r = idempotent([{ op: "FIND_REPLACE", kind: "image", find: SHA_A, replace: SHA_B }]);
    expect(r.html).not.toContain(SHA_A);
    expect(el(r.html, "6")?.getAttribute("srcset")).toBe(`cf-asset:${SHA_B} 2x`);
  });
  it("replaces colors in inline styles and stylesheets, not selectors or url(#id)", () => {
    const r = idempotent([{ op: "FIND_REPLACE", kind: "color", find: "#F00", replace: "#00aa00" }]);
    expect(el(r.html, "13")?.getAttribute("style")).toBe("color: #00aa00; margin: 0");
    const css = el(r.html, "3")!.textContent!;
    expect(css).toContain(".x{background:#00aa00;border-color:#00aa00}");
    expect(css).toContain("#f00{color:blue}");
    expect(css).toContain("url(#f00)");
    expect(apply([{ op: "FIND_REPLACE", kind: "color", find: "red-ish", replace: "#000" }]).skipped).toEqual([0]);
  });
  it("previews matches without changing anything", () => {
    const t = findMatches(PAGE, "text", "jane");
    expect(t.total).toBeGreaterThanOrEqual(7);
    expect(t.matches.find((m) => m.id === "16")?.where).toBe("value");
    expect(t.matches.find((m) => m.id === "28")).toMatchObject({ where: "text", match: "Jane", before: "Frame & " });
    expect(findMatches(PAGE, "image", SHA_A).total).toBe(4);
    expect(findMatches(PAGE, "color", "#ff0000").total).toBe(4);
  });
});

describe("UP_TO_DATE", () => {
  it("wraps the date in a span that knows its format and offset", () => {
    const op: CaptureOp = { op: "UP_TO_DATE", id: "13", dateText: "Dec 5, 2026", format: "MMM D, YYYY", offset: { unit: "day", count: 2, direction: "past" } };
    const r = idempotent([op]);
    const span = el(r.html, "13-t1")!;
    expect(span.textContent).toBe("Dec 5, 2026");
    expect(JSON.parse(span.getAttribute("data-cf-date")!)).toEqual({ format: "MMM D, YYYY", offset: { unit: "day", count: 2, direction: "past" } });
    expect(el(r.html, "13")?.textContent).toBe("Hello Jane Doe, last login Dec 5, 2026.");
    expect(apply([{ ...op, dateText: "Dec 5 2026" }]).skipped).toEqual([0]);
  });
  it("keeps a range's width", () => {
    const r = apply([{ op: "UP_TO_DATE", id: "35", dateText: "Dec 7, 2026", format: "MMM D, YYYY", rangeStartText: "Dec 1, 2026" }]);
    expect(r.skipped).toEqual([]);
    const d = doc(r.html);
    const tree = new CaptureTree(d);
    freshenDates(tree.elements(), new Date(2027, 2, 10));
    expect(tree.get("35")?.textContent).toBe("Range Mar 4, 2027 – Mar 10, 2027");
  });
});

describe("dates", () => {
  it("formats and parses Day.js patterns", () => {
    const d = new Date(2026, 11, 5, 14, 7, 9);
    expect(formatDate(d, "dddd, MMMM Do YYYY [at] h:mm A")).toBe("Saturday, December 5th 2026 at 2:07 PM");
    expect(formatDate(d, "YYYY-MM-DD HH:mm:ss")).toBe("2026-12-05 14:07:09");
    expect(parseDate("2026-12-05", "YYYY-MM-DD")?.getDate()).toBe(5);
    expect(parseDate("Feb 30, 2026", "MMM D, YYYY")).toBeNull();
    expect(parseDate("3:30 pm", "h:mm a")?.getHours()).toBe(15);
    expect(shiftDate(new Date(2026, 0, 31), { unit: "month", count: 1, direction: "future" }).getDate()).toBe(28);
  });
});

describe("FORCE_HOVER", () => {
  it("marks the element and its ancestors, and rewrites :hover rules once", () => {
    const r = idempotent([{ op: "FORCE_HOVER", id: "18", on: true }]);
    expect(el(r.html, "18")?.getAttribute("data-cf-hover")).toBe("self");
    expect(el(r.html, "10")?.getAttribute("data-cf-hover")).toBe("in");
    expect(el(r.html, "3")?.textContent).toContain(".btn:is(:hover,[data-cf-hover]){");
    const off = apply([{ op: "FORCE_HOVER", id: "18", on: false }], r.html);
    expect(off.html).not.toContain('data-cf-hover="');
  });
  it("keeps ancestors marked while another element is still forced", () => {
    const r = apply([{ op: "FORCE_HOVER", id: "18", on: true }, { op: "FORCE_HOVER", id: "14", on: true }, { op: "FORCE_HOVER", id: "18", on: false }]);
    expect(el(r.html, "13")?.getAttribute("data-cf-hover")).toBe("in");
    expect(el(r.html, "10")?.getAttribute("data-cf-hover")).toBe("in");
    expect(el(r.html, "18")?.hasAttribute("data-cf-hover")).toBe(false);
  });
  it("rewrites selectors only", () => {
    expect(hoverRewrite("a:hover > b:hover::after, c:not(:hover){x:y}@media(hover:hover){d:hover{e:f}}")).toBe(
      "a:is(:hover,[data-cf-hover]) > b:is(:hover,[data-cf-hover])::after, c:not(:is(:hover,[data-cf-hover])){x:y}@media(hover:hover){d:is(:hover,[data-cf-hover]){e:f}}",
    );
  });
});

describe("SCROLL, TETHER, SCROLL_SYNC, ANIMATE_TEXT", () => {
  it("store their settings in attributes the renderer and player read", () => {
    const r = idempotent([
      { op: "SCROLL", id: "10", axis: "y", offset: 120 },
      { op: "SCROLL", id: "10", axis: "y", lock: true },
      { op: "TETHER", id: "19", to: "18", dx: 4, dy: -2 },
      { op: "SCROLL_SYNC", id: "29", with: "10" },
      { op: "ANIMATE_TEXT", id: "11", delay: 1.5 },
    ]);
    const m = el(r.html, "10")!;
    expect(m.getAttribute("data-cf-scroll-y")).toBe("120;lock");
    expect(el(r.html, "19")?.getAttribute("data-cf-tether")).toBe("18;4;-2");
    expect(el(r.html, "29")?.getAttribute("data-cf-scroll-sync")).toBe("10");
    expect(el(r.html, "11")?.getAttribute("data-cf-type")).toBe("1.5");
    const off = apply([{ op: "SCROLL", id: "10", axis: "y", offset: 0, lock: false }, { op: "TETHER", id: "19", to: null }, { op: "SCROLL_SYNC", id: "29", with: null }, { op: "ANIMATE_TEXT", id: "11", delay: null }], r.html);
    expect(off.html).toBe(PAGE);
  });
  it("refuses missing partners and textless typing", () => {
    expect(apply([{ op: "TETHER", id: "19", to: "nope" }, { op: "SCROLL_SYNC", id: "29", with: "29" }, { op: "ANIMATE_TEXT", id: "19", delay: 1 }]).skipped).toEqual([0, 1, 2]);
  });
});

describe("fresh ids", () => {
  it("are unique and the same on every replay", () => {
    const ops: CaptureOp[] = [
      { op: "INSERT", id: "18", position: "after", html: "<p>a</p>" },
      { op: "INSERT", id: "18", position: "after", html: "<p>b</p>" },
      { op: "DUPLICATE", id: "18-i1", newId: "18-i1-d1" },
    ];
    const a = apply(ops), b = apply(ops);
    expect(a.html).toBe(b.html);
    const ids = new CaptureTree(doc(a.html)).elements().map((e) => e.getAttribute("data-cf")).filter(Boolean);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain("18-i2");
  });
});

describe("outline and anchors", () => {
  it("lists meaningful elements with ids, roles, text, values and markers", () => {
    const html = apply([{ op: "HIDE", id: "31", hidden: true }]).html;
    const o = outline(html);
    const byId = new Map(o.nodes.map((n) => [n.id, n]));
    expect(byId.get("18")).toMatchObject({ tag: "button", role: "button", text: "Add user" });
    expect(byId.get("16")).toMatchObject({ role: "textbox", name: "Email", value: "jane@acme.com", placeholder: "you@example.com" });
    expect(byId.get("19")?.flags).toContain("overlay?");
    expect(byId.get("31")?.flags).toContain("hidden");
    expect(byId.get("22")?.text).toBe("Shadow Jane");
    expect(byId.get("28")?.parent).toBe("24");
    const text = outlineText(o);
    expect(text).toContain('#18 button "Add user"');
  });
  it("can show every element, or one subtree", () => {
    expect(outline(PAGE, { all: true }).nodes.length).toBeGreaterThan(outline(PAGE).nodes.length);
    expect(outline(PAGE, { root: "29" }).nodes.map((n) => n.id)).toEqual(["29", "30", "31"]);
  });
  it("ranks elements against a description", () => {
    const o = outline(PAGE);
    expect(resolveAnchor(o, "the Add user button")[0]?.id).toBe("18");
    expect(resolveAnchor(o, "email field")[0]?.id).toBe("16");
    expect(resolveAnchor(o, 'link "Users"')[0]?.id).toBe("8");
  });
});

describe("css helpers", () => {
  it("edit declaration lists", () => {
    expect(setDecls("color: red; background: url('a;b'); color: blue", [{ property: "color", value: "green" }])).toBe("color: green; background: url('a;b')");
    expect(normalizeColor("rgb(255 0 0 / 50%)")).toBe("#ff000080");
  });
});

describe("renderer", () => {
  it("styles op attributes in the document, shadow roots and frames", () => {
    const out = renderCapture(PAGE, { assetUrl: (s) => `/a/${s}` });
    expect(out.split(OP_CSS.slice(0, 40)).length - 1).toBe(3); // main document, shadow root, frame
    expect(OP_CSS).toContain('[data-cf-blur="12"]{filter:blur(12px)!important}');
  });
});
