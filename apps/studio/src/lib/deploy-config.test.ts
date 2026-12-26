import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "../../../..");
const read = (f: string) => readFileSync(join(root, f), "utf8");
const COMPOSE = ["docker-compose.yml", "deploy/selfhost/compose.yml"];

/** One service's lines in a compose file. */
const service = (text: string, name: string) => new RegExp(`^  ${name}:\\n((?:(?:    .*)?\\n)*)`, "m").exec(text)![1]!;

describe("the renderer, which opens other people's websites", () => {
  it.each(COMPOSE)("gets its own secret and no other in %s", (f) => {
    const env = service(read(f), "renderer").split("\n").filter((l) => !l.trim().startsWith("#")).join("\n");
    expect(env).toContain("RENDERER_SECRET: ${RENDERER_SECRET}");
    expect(env.match(/\w*(SECRET|PASSWORD|DATABASE_URL)\w*(?=:)/g)).toEqual(["RENDERER_SECRET"]);
    expect(service(read(f), "studio")).toContain("RENDERER_SECRET:");
  });
});

describe("builds are repeatable", () => {
  const dockerfiles = [...readdirSync(join(root, "deploy/docker")).filter((f) => f.endsWith(".Dockerfile")).map((f) => `deploy/docker/${f}`), "apps/renderer/Dockerfile"];
  const workflows = readdirSync(join(root, ".github/workflows")).map((f) => `.github/workflows/${f}`);

  it.each(dockerfiles)("%s starts from exact images and installs from a lockfile", (f) => {
    const text = read(f);
    const stages = [...text.matchAll(/ AS (\S+)$/gm)].map((m) => m[1]);
    for (const [, image] of text.matchAll(/^FROM (\S+)/gm)) if (!stages.includes(image)) expect(image).toMatch(/@sha256:[0-9a-f]{64}$/);
    expect(text).not.toMatch(/\bnpm install|npx --yes|pnpm@\d+ /);
  });
  it.each([...COMPOSE, ...workflows])("%s names exact images", (f) => {
    for (const [, image] of read(f).matchAll(/^\s+image: (\S+)/gm)) if (!image!.startsWith("${CF_IMAGE_PREFIX")) expect(image).toMatch(/@sha256:[0-9a-f]{64}$/);
  });
  it.each(workflows)("%s uses exact actions", (f) => {
    for (const [, action] of read(f).matchAll(/uses: (\S+)/g)) expect(action).toMatch(/@[0-9a-f]{40}$/);
  });
  it("migrates with the Prisma the studio is built with", () => {
    const locked = /^ {2}prisma@([\d.]+):/m.exec(read("pnpm-lock.yaml"))![1];
    expect(JSON.parse(read("deploy/docker/migrate/package.json")).dependencies.prisma).toBe(locked);
    expect(JSON.parse(read("deploy/docker/migrate/package-lock.json")).packages["node_modules/prisma"].version).toBe(locked);
  });
});
