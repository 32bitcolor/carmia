import { Course } from "@courseforge/schema";
import { describe, expect, it } from "vitest";
import { decodeState, encodeState } from "./state.ts";
import { startState } from "./tracker.ts";

const course = Course.parse({ id: "c", title: "T", lessons: [{ id: "a", title: "A", blocks: [] }, { id: "b", title: "B", blocks: [] }] });
const saved = (version?: number) => decodeState(course, encodeState(course, { done: ["a"], quizzes: {}, location: "b", ...(version !== undefined && { version }) }));

describe("live package updates", () => {
  it("round-trips the published version in suspend data", () => {
    expect(saved(3)?.version).toBe(3);
    expect(saved()?.version).toBeUndefined();
  });
  it("same version: resume, no notice", () => {
    expect(startState(course, saved(2), { version: 2, notify: true, reset: true })).toMatchObject({ update: null, state: { done: ["a"], version: 2 } });
  });
  it("newer version + notify: resume and tell the learner", () => {
    expect(startState(course, saved(1), { version: 2, notify: true, reset: false })).toMatchObject({ update: "notify", state: { done: ["a"], location: "b", version: 2 } });
  });
  it("newer version + reset: start over (and say why)", () => {
    expect(startState(course, saved(1), { version: 2, notify: false, reset: true })).toMatchObject({ update: "reset", state: { done: [], version: 2 } });
  });
  it("neither option: resume silently; progress from before versions were recorded is kept", () => {
    expect(startState(course, saved(1), { version: 2, notify: false, reset: false }).update).toBeNull();
    expect(startState(course, saved(), { version: 5, notify: true, reset: true })).toMatchObject({ update: null, state: { done: ["a"], version: 5 } });
  });
  it("first launch: nothing to tell", () => {
    expect(startState(course, null, { version: 4, notify: true, reset: true })).toMatchObject({ update: null, state: { done: [], version: 4 } });
  });
});
