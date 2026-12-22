#!/usr/bin/env bash
# Write Carmia's software bill of materials (what it ships, not its development tools): CycloneDX and SPDX.
#   deploy/sbom.sh <version> [output folder]      (after pnpm install: licenses are read from the packages)
set -euo pipefail
VERSION="${1:?version, e.g. 2.3.0}"
OUT="$(mkdir -p "${2:-sbom}" && cd "${2:-sbom}" && pwd)"
cd "$(dirname "$0")/.."
pnpm sbom --prod --sbom-type application --sbom-format cyclonedx --sbom-spec-version 1.6 --out "$OUT/carmia-$VERSION.cdx.json" >/dev/null
pnpm sbom --prod --sbom-type application --sbom-format spdx --out "$OUT/carmia-$VERSION.spdx.json" >/dev/null
# The workspace's own version is 0.0.0: name the release.
python3 - "$OUT" "$VERSION" <<'PY'
import json, re, sys
out, v = sys.argv[1:]
# Packages with builds for many platforms list them all; only this platform's (Linux, like the images) are installed.
other = lambda name, lic: not lic and re.search(r"(darwin|win32|freebsd|openbsd|netbsd|sunos|aix|android|webcontainers|linux)", name)
p = f"{out}/carmia-{v}.cdx.json"; d = json.load(open(p)); d["metadata"]["component"]["version"] = v
gone = {c["bom-ref"] for c in d["components"] if other(c["name"], c.get("licenses"))}
d["components"] = [c for c in d["components"] if c["bom-ref"] not in gone]
d["dependencies"] = [{**x, "dependsOn": [r for r in x.get("dependsOn", []) if r not in gone]} for x in d.get("dependencies", []) if x["ref"] not in gone]
json.dump(d, open(p, "w"), indent=1)
missing = [x["name"] for x in d["components"] if not x.get("licenses")]
print(f"{len(d['components'])} components; without a license: {', '.join(missing) or 'none'}")
p = f"{out}/carmia-{v}.spdx.json"; d = json.load(open(p)); d["name"] = f"carmia-{v}"
none = ("NOASSERTION", "NONE", None)
gone = {x["SPDXID"] for x in d["packages"] if other(x["name"], x.get("licenseDeclared") not in none or x.get("licenseConcluded") not in none)}
d["packages"] = [x for x in d["packages"] if x["SPDXID"] not in gone]
d["relationships"] = [r for r in d.get("relationships", []) if r["spdxElementId"] not in gone and r["relatedSpdxElement"] not in gone]
for x in d["packages"]:
    if x["name"] == "carmia": x["versionInfo"] = v
json.dump(d, open(p, "w"), indent=1)
print(f"{len(d['packages'])} SPDX packages")
PY
