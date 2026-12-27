import { execFileSync } from "node:child_process";
import { chmodSync, copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// The carmia command, with a stand-in for Docker that notes the settings each `docker compose up` would start with.
// Compose lets the environment win over .env, so a setting read before the change would quietly undo it.
const script = join(import.meta.dirname, "../../../../deploy/selfhost/carmia");
let dir: string;
const run = (args: string[], env: Record<string, string> = {}) =>
  execFileSync("bash", [join(dir, "carmia"), ...args], { env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, CARMIA_DIR: dir, ...env }, encoding: "utf8" });
const started = () => readFileSync(join(dir, "started"), "utf8").trim().split("\n");

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "carmia-cli-"));
  copyFileSync(script, join(dir, "carmia"));
  writeFileSync(join(dir, ".env"), "PUBLIC_URL=http://localhost\nSMTP_URL=\nMAIL_FROM=\nTTS_MODEL=old\n");
  writeFileSync(join(dir, "docker"), `#!/usr/bin/env bash\n[[ " $* " == *" up "* ]] && printf '%s|%s|%s\\n' "$SMTP_URL" "$MAIL_FROM" "\${TTS_MODEL-gone}" >> "${dir}/started"\nexit 0\n`);
  chmodSync(join(dir, "docker"), 0o755);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("the carmia command", () => {
  it("starts Carmia with the setting it just changed", () => {
    run(["set", "SMTP_URL", "smtp://user:pa$word@smtp.example.com:587"]);
    run(["set", "MAIL_FROM", "Carmia <carmia@example.com>"]);
    expect(started()).toEqual(["smtp://user:pa$word@smtp.example.com:587||old", "smtp://user:pa$word@smtp.example.com:587|Carmia <carmia@example.com>|old"]);
  });

  it("starts Carmia with what was edited, and without what was removed", () => {
    writeFileSync(join(dir, "editor"), `#!/usr/bin/env bash\nsed -i -e 's/^MAIL_FROM=.*/MAIL_FROM=new@example.com/' -e '/^TTS_MODEL=/d' "$1"\n`);
    chmodSync(join(dir, "editor"), 0o755);
    run(["edit"], { EDITOR: join(dir, "editor") });
    expect(started()).toEqual(["|new@example.com|gone"]);
  });
});
