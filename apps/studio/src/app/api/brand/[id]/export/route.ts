import { slug, toCssVariables, toDTCG, toSkillMarkdown, toTailwind } from "@courseforge/brand";
import { zipSync, type Zippable } from "fflate";
import { readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import sharp from "sharp";
import { ASSET_DIR } from "@/lib/assets";
import { currentUser } from "@/lib/auth";
import { getKit } from "@/lib/brand-kits";

const file = (body: string | Uint8Array, name: string, type: string) =>
  new Response(body as BodyInit, { headers: { "content-type": type, "content-disposition": `attachment; filename="${name}"` } });

/** Download a kit as DTCG tokens, CSS variables, a Tailwind theme, or a Claude skill package. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await currentUser())) return Response.json({ error: "Sign in first." }, { status: 401 });
  const row = await getKit((await params).id);
  if (!row) return new Response("Not found", { status: 404 });
  const kit = row.kit;
  const s = slug(kit.name);
  const format = new URL(req.url).searchParams.get("format") ?? "skill";
  if (format === "dtcg") return file(JSON.stringify(toDTCG(kit), null, 2), `${s}.tokens.json`, "application/json");
  if (format === "css") return file(toCssVariables(kit, (src) => src), `${s}-theme.css`, "text/css");
  if (format === "tailwind") return file(toTailwind(kit), `${s}-tailwind.css`, "text/css");
  if (format !== "skill") return new Response("Unknown format", { status: 400 });

  // Claude skill package: SKILL.md + machine-readable tokens + logo PNGs + font files.
  const enc = new TextEncoder();
  const root = `${s}-brand`;
  const files: Zippable = {};
  const read = (src: string) => readFile(join(/* turbopackIgnore: true */ ASSET_DIR, basename(src))).catch(() => null);
  const logos: { path: string; kind: string }[] = [];
  for (const [kind, media] of Object.entries(kit.logo)) {
    if (!media?.src.startsWith("/assets/")) continue;
    const data = await read(media.src);
    if (!data) continue;
    const path = `assets/logo-${kind === "onDark" ? "on-dark" : kind}.png`;
    files[`${root}/${path}`] = [new Uint8Array(await sharp(data).png().toBuffer()), { level: 0 }];
    logos.push({ path, kind });
  }
  const fonts: { path: string; family: string; weight: string; style: string }[] = [];
  const fontPath = new Map<string, string>();
  for (const role of [kit.typography.heading, kit.typography.body]) {
    if (role.license === "unknown") continue;
    for (const f of role.faces) {
      if (fontPath.has(f.src)) continue;
      const data = await read(f.src);
      if (!data) continue;
      const path = `fonts/${slug(f.family)}-${f.weight.replace(" ", "-")}${f.style === "italic" ? "-italic" : ""}-${fontPath.size + 1}.${f.src.split(".").pop()}`;
      fontPath.set(f.src, path);
      files[`${root}/${path}`] = [new Uint8Array(data), { level: 0 }];
      fonts.push({ path, family: f.family, weight: f.weight, style: f.style });
    }
  }
  files[`${root}/SKILL.md`] = [enc.encode(toSkillMarkdown(kit, { logos, fonts })), { level: 6 }];
  files[`${root}/tokens.json`] = [enc.encode(JSON.stringify(toDTCG(kit), null, 2)), { level: 6 }];
  files[`${root}/theme.css`] = [enc.encode(toCssVariables(kit, (src) => fontPath.get(src) ?? src)), { level: 6 }];
  files[`${root}/tailwind.css`] = [enc.encode(toTailwind(kit)), { level: 6 }];
  return file(zipSync(files), `${root}.zip`, "application/zip");
}
