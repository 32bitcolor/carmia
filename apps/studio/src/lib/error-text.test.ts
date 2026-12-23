import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { errorText } from "./error-text";

class OwnError extends Error {
  constructor(m: string, public status = 400) {
    super(m);
  }
}
beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));
afterEach(() => vi.restoreAllMocks());

describe("errorText", () => {
  it("passes on messages written for people, without logging them", () => {
    expect(errorText(new Error("Give the folder a name."))).toBe("Give the folder a name.");
    expect(errorText(new OwnError("That capture doesn't exist any more.", 404))).toBe("That capture doesn't exist any more.");
    expect(console.error).not.toHaveBeenCalled();
  });
  it("keeps internal errors in the log", () => {
    const prisma = Object.assign(new Error("Invalid `prisma.asset.update()` invocation in /app/server.js"), { name: "PrismaClientKnownRequestError", code: "P2002" });
    const file = Object.assign(new Error("ENOENT: no such file or directory, open '/data/assets/x'"), { code: "ENOENT" });
    for (const e of [prisma, file, new TypeError("Cannot read properties of undefined (reading 'id')"), "a string", null]) expect(errorText(e, "That didn't work.")).toBe("That didn't work.");
    expect(console.error).toHaveBeenCalledTimes(5);
  });
  it("says so when the thing is gone", () => {
    expect(errorText(Object.assign(new Error("No record was found"), { name: "PrismaClientKnownRequestError", code: "P2025" }))).toMatch(/doesn't exist any more/);
  });
});
