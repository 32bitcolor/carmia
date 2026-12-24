import { describe, expect, it } from "vitest";
import { readJson, readText } from "./read-body";

const post = (body: BodyInit, headers: Record<string, string> = {}) => new Request("http://x/", { method: "POST", body, headers, duplex: "half" } as RequestInit);

describe("reading a request anyone can send", () => {
  it("reads what fits, across chunks and accents", async () => {
    expect(await readText(post("h\u00e9llo"), 6)).toBe("h\u00e9llo");
    expect(await readJson(post('{"a":1}'), 100)).toEqual({ a: 1 });
    expect(await readJson(post("nope"), 100)).toBeNull();
  });
  it("stops reading a body that never ends", async () => {
    let sent = 0;
    const endless = new ReadableStream<Uint8Array>({ pull(c) { sent += 1000; c.enqueue(new Uint8Array(1000)); } });
    expect(await readText(post(endless), 5000)).toBeNull();
    expect(sent).toBeLessThan(20_000);
  });
  it("refuses by the length it's told, without reading", async () => {
    expect(await readText(post("abc", { "content-length": "999999" }), 100)).toBeNull();
  });
});
