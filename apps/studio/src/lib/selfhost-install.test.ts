import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Which settings files the installer uses, run with stand-ins for Docker and curl. Only that part of the script runs:
// the rest needs root and a machine of its own (tests/selfhost-upgrade.e2e.mjs).
const script = readFileSync(join(import.meta.dirname, "../../../../deploy/selfhost/install.sh"), "utf8");
const part = script.slice(script.indexOf('VERSION="${VERSION#v}"'), script.indexOf("printf '%sCarmia%s · open-source"));
const use = script.match(/^if .*latest_config; fi$/m)![0];
const COMMIT = "8f57b2b0123456789abcdef0123456789abcdef0";
const RAW = "https://raw.githubusercontent.com/32bitcolor/carmia";

function configUrl({ version = "latest", sha = COMMIT, known = true, pull = true, base = "", source = "" } = {}) {
  const out = execFileSync("bash", ["-euo", "pipefail", "-c", `
    VERSION=${version} CF_BASE_URL='${base}' SOURCE='${source}' LOGS=/tmp BASE_URL="\${CF_BASE_URL:-${RAW}/main/deploy/selfhost}"
    info() { :; }; die() { echo "died: $1"; exit 0; }
    docker() { case "$1" in pull) ${pull ? "true" : "false"} ;; image) printf 'PATH=/bin\\nGIT_SHA=${sha}\\nPORT=3000\\n' ;; esac; }
    curl() { ${known ? "true" : "return 22"}; }
    ${part.replaceAll('"$LOGS/pull.log"', "/dev/null")}
    ${use}
    echo "$CONFIG_URL"`], { encoding: "utf8" });
  return out.trim();
}

describe("the installer's settings files", () => {
  it("come from the commit the latest images were built from, not from the main branch", () => expect(configUrl()).toBe(`${RAW}/${COMMIT}/deploy/selfhost`));
  it("come from a named release's tag", () => {
    expect(configUrl({ version: "2.12.3" })).toBe(`${RAW}/v2.12.3/deploy/selfhost`);
    expect(configUrl({ version: "v2.12.3" })).toBe(`${RAW}/v2.12.3/deploy/selfhost`);
  });
  it("are the newest for images that name no commit of this repository", () => {
    expect(configUrl({ sha: "dev" })).toBe(`${RAW}/main/deploy/selfhost`);
    expect(configUrl({ known: false })).toBe(`${RAW}/main/deploy/selfhost`);
  });
  it("come from where they were told to", () => expect(configUrl({ base: "http://files.lan" })).toBe("http://files.lan"));
  it("nothing changes when the images can't be downloaded", () => expect(configUrl({ pull: false })).toBe("died: Couldn't download Carmia."));
});
