import { PRESETS } from "@carmia/design";
import { BrandKit, brandSampleCourse, contrastReport, toCssVariables, toDTCG, toTailwind, type BrandKitInput } from "@carmia/brand";
import { z } from "zod";
import { importUrlImage } from "../../asset-import";
import { importBrand } from "../../brand-import";
import { applyKitToCourse, canEditKit, canManageBrands, createKit, deleteKit, findFont, getKit, listKits, saveKit, setDefaultKit, type KitRow } from "../../brand-kits";
import { renderLesson } from "../../renderer";
import { PUBLIC_URL } from "../../public-url";
import { type ToolContext, fail, ok } from "../shared";

export function registerBrandTools({ user, agent, tool, assertCourse }: ToolContext) {
  /* ---------------------------------------------------------- brand kits */

  const kitUrl = (id: string) => `${PUBLIC_URL}/brand/${id}`;
  const kitSummary = (r: KitRow) => ({
    id: r.id,
    name: r.name,
    is_default: r.isDefault,
    version: r.version,
    colors: { primary: r.kit.colors.primary, secondary: r.kit.colors.secondary, accent: r.kit.colors.accent, neutral: r.kit.colors.neutral, heading: r.kit.colors.heading },
    fonts: { heading: r.kit.typography.heading.family, body: r.kit.typography.body.family },
    shape: r.kit.shape,
    mode: r.kit.mode,
    locks: r.kit.locks,
    has_logo: !!(r.kit.logo.primary ?? r.kit.logo.onDark),
    has_voice_guidance: !!(r.kit.guidance.voice || r.kit.guidance.do.length),
    editor_url: kitUrl(r.id),
  });
  const kitDetail = (r: KitRow) => ({ ...kitSummary(r), kit: r.kit, contrast: contrastReport(r.kit) });

  const KitFields = {
    name: z.string().min(1).max(80).optional(),
    description: z.string().max(500).optional(),
    colors: z.object({ primary: z.string().optional(), secondary: z.string().nullable().optional(), accent: z.string().nullable().optional(), neutral: z.string().nullable().optional(), heading: z.string().nullable().optional().describe("Headings and titles; null for near-black") }).optional().describe("Any CSS colors. null removes a color"),
    heading_font: z.string().optional().describe("A font from list_fonts, or any Google Fonts family (its files are stored here)"),
    body_font: z.string().optional(),
    heading_weight: z.number().int().min(100).max(900).optional(),
    shape: z.enum(["sharp", "soft", "round"]).optional(),
    mode: z.enum(["light", "dark"]).optional(),
    motion: z.enum(["calm", "crisp", "playful", "cinematic"]).optional(),
    base: z.enum(Object.keys(PRESETS) as [string, ...string[]]).optional().describe("Starter theme whose structure (cards, heading scale) the kit builds on"),
    logo_url: z.string().url().optional().describe("Public image URL of the logo for light backgrounds"),
    logo_on_dark_url: z.string().url().optional(),
    voice: z.string().max(4000).optional().describe("Voice and tone guidance for writing"),
    do: z.array(z.string().max(400)).max(20).optional(),
    dont: z.array(z.string().max(400)).max(20).optional(),
    imagery: z.string().max(2000).optional(),
    locks: z.array(z.enum(["colors", "typography", "shape", "mode", "motion", "logo"])).optional().describe("Owners only: parts courses can't override (people or AI)"),
  };
  type KitFieldArgs = { name?: string; description?: string; colors?: { primary?: string; secondary?: string | null; accent?: string | null; neutral?: string | null; heading?: string | null }; heading_font?: string; body_font?: string; heading_weight?: number; shape?: "sharp" | "soft" | "round"; mode?: "light" | "dark"; motion?: "calm" | "crisp" | "playful" | "cinematic"; base?: string; logo_url?: string; logo_on_dark_url?: string; voice?: string; do?: string[]; dont?: string[]; imagery?: string; locks?: BrandKit["locks"] };

  /** Fold agent-supplied fields into a kit, sourcing fonts and logos as needed. */
  async function withFields(base: BrandKitInput, a: KitFieldArgs): Promise<BrandKit> {
    const kit = BrandKit.parse(base);
    if (a.name) kit.name = a.name;
    if (a.description !== undefined) kit.description = a.description;
    if (a.colors) {
      const { normalizeColor } = await import("@carmia/brand");
      for (const k of ["primary", "secondary", "accent", "neutral", "heading"] as const) {
        const v = a.colors[k];
        if (v === undefined) continue;
        if (v === null) {
          if (k === "primary") throw new Error("A kit needs a primary color.");
          delete kit.colors[k];
          continue;
        }
        const hex = normalizeColor(v);
        if (!hex) throw new Error(`colors.${k}: "${v}" isn't a color.`);
        kit.colors[k] = hex;
      }
    }
    if (a.heading_font) kit.typography.heading = await findFont(a.heading_font, "heading", user.id, a.heading_weight ?? kit.typography.heading.weight);
    else if (a.heading_weight) kit.typography.heading.weight = a.heading_weight;
    if (a.body_font) kit.typography.body = await findFont(a.body_font, "body", user.id);
    for (const k of ["shape", "mode", "motion", "base"] as const) if (a[k]) (kit as Record<string, unknown>)[k] = a[k];
    for (const [field, url] of [["primary", a.logo_url], ["onDark", a.logo_on_dark_url]] as const) {
      if (!url) continue;
      const img = await importUrlImage(url, user.id);
      kit.logo[field] = { src: img.src, alt: `${kit.name} logo`, decorative: false, focal: { x: 0.5, y: 0.5 }, width: img.width, height: img.height };
    }
    if (a.voice !== undefined) kit.guidance.voice = a.voice;
    if (a.do) kit.guidance.do = a.do;
    if (a.dont) kit.guidance.dont = a.dont;
    if (a.imagery !== undefined) kit.guidance.imagery = a.imagery;
    if (a.locks) {
      if (user.role !== "OWNER") throw new Error("Only an owner can lock or unlock a brand kit.");
      kit.locks = a.locks;
    }
    return kit;
  }

  tool(
    "list_brand_kits",
    { title: "List brand kits", description: "The organization's brand kits (colors, fonts, logo, voice). Apply one to a course with apply_brand_kit, or pass brand_kit_id to create_course.", annotations: { readOnlyHint: true } },
    async () => ok((await listKits()).map(kitSummary)),
  );

  tool(
    "get_brand_kit",
    { title: "Get brand kit", description: "A brand kit in full, including voice and tone, do/don't rules and imagery guidance. Follow the guidance when writing or choosing images for a course in this brand. format gives its design tokens as a file for other tools instead.", inputSchema: { kit_id: z.string(), format: z.enum(["kit", "tokens", "css", "tailwind"]).default("kit").describe("tokens: design-token JSON (DTCG); css: CSS variables; tailwind: a Tailwind theme") }, annotations: { readOnlyHint: true } },
    async ({ kit_id, format }: { kit_id: string; format: "kit" | "tokens" | "css" | "tailwind" }) => {
      const r = await getKit(kit_id);
      if (!r) return fail(`No brand kit with id ${kit_id}. Use list_brand_kits.`);
      if (format === "kit") return ok(kitDetail(r));
      if (format === "tokens") return ok(toDTCG(r.kit));
      return { content: [{ type: "text", text: format === "css" ? toCssVariables(r.kit) : toTailwind(r.kit) }] };
    },
  );

  tool(
    "import_brand_kit",
    {
      title: "Import brand kit",
      description:
        "Create a brand kit from a website (url), or from brand documents you have, such as a Claude/ChatGPT design-skill package (files: { 'SKILL.md': '…', 'references/colors.md': '…' }), a design-token JSON, CSS variables or a Tailwind config (text). Color roles, fonts (self-hosted from Google Fonts when possible), logos and voice guidance are extracted, and the theme is checked for WCAG AA. Review the result, fix anything with update_brand_kit, then apply it.",
      inputSchema: {
        url: z.string().optional().describe("A brand's website, e.g. https://example.com"),
        files: z.record(z.string(), z.string()).optional().describe("Text files of a skill package or design-system folder, keyed by path"),
        text: z.string().optional().describe("One pasted document: SKILL.md, tokens JSON, CSS or Tailwind config"),
        filename: z.string().optional().describe("Name of the pasted document, e.g. tokens.json"),
        name: z.string().optional().describe("Name for the kit (default: detected)"),
      },
    },
    async (a: { url?: string; files?: Record<string, string>; text?: string; filename?: string; name?: string }) => {
      const source = a.url ? { url: a.url } : a.files ? { files: a.files, name: a.name } : a.text ? { text: a.text, filename: a.filename } : null;
      if (!source) return fail("Give a url, files or text to import from.");
      if (!(await canManageBrands(user))) return fail(user.role === "VIEWER" ? "Your role is Viewer: you can't create brand kits." : "Only owners can create brand kits here.");
      const r = await importBrand(source, user, { name: a.name });
      return ok({ ...kitDetail(r.row), notes: r.notes }, `Imported "${r.row.name}". Check the colors and fonts (preview_brand_kit shows a sample), adjust with update_brand_kit, then apply_brand_kit. The owner can review it at ${kitUrl(r.row.id)}`);
    },
  );

  tool(
    "create_brand_kit",
    { title: "Create brand kit", description: "Create a brand kit from fields you specify (for example ones you extracted from brand guidelines). Fonts are self-hosted from Google Fonts automatically.", inputSchema: { ...KitFields, name: z.string().min(1).max(80), colors: KitFields.colors.unwrap().extend({ primary: z.string() }) } },
    async (a: KitFieldArgs & { name: string }) => {
      if (!(await canManageBrands(user))) return fail(user.role === "VIEWER" ? "Your role is Viewer: you can't create brand kits." : "Only owners can create brand kits here.");
      const kit = await withFields({ name: a.name, colors: { primary: a.colors!.primary! }, provenance: { source: "manual", origin: agent, confidence: {}, notes: [] } }, a);
      const row = await createKit(user, kit);
      return ok(kitDetail(row), `Created the "${row.name}" brand kit. Apply it with apply_brand_kit.`);
    },
  );

  tool(
    "update_brand_kit",
    { title: "Update brand kit", description: "Change a brand kit's colors, fonts, shape, mode, motion, logo or guidance. Courses using the kit keep their snapshot until it's re-applied. is_default (organization owners) makes it the kit new courses start with, or stops that.", inputSchema: { kit_id: z.string(), ...KitFields, is_default: z.boolean().optional() }, annotations: { destructiveHint: true } },
    async ({ kit_id, is_default, ...a }: KitFieldArgs & { kit_id: string; is_default?: boolean }) => {
      const r = await getKit(kit_id);
      if (!r) return fail(`No brand kit with id ${kit_id}.`);
      if (!(await canManageBrands(user))) return fail("Only owners can change brand kits here.");
      if (!canEditKit(user, r.kit)) return fail("This brand kit is locked. Only an owner can change it.");
      if (is_default !== undefined && user.role !== "OWNER") return fail("Only an owner can choose the default brand kit.");
      if (Object.keys(a).length) await saveKit(user, kit_id, await withFields(r.kit, a), r.version);
      if (is_default !== undefined && is_default !== r.isDefault) await setDefaultKit(user, is_default ? kit_id : null);
      return ok(kitDetail((await getKit(kit_id))!), "Brand kit updated. Re-apply it to courses with apply_brand_kit to pick up the changes.");
    },
  );

  tool(
    "apply_brand_kit",
    { title: "Apply brand kit", description: "Brand a course in one call: colors, fonts, shape, motion, light/dark mode and the cover logo. Replaces the course's theme. Every text color is solved for WCAG AA.", inputSchema: { course_id: z.string(), kit_id: z.string() } },
    async ({ course_id, kit_id }: { course_id: string; kit_id: string }) => {
      await assertCourse(course_id, "edit");
      const { kit, report } = await applyKitToCourse(course_id, kit_id, user, agent);
      const g = kit.kit.guidance;
      const voice = [g.voice && `Voice: ${g.voice}`, g.do.length && `Do: ${g.do.join("; ")}`, g.dont.length && `Don't: ${g.dont.join("; ")}`, g.imagery && `Imagery: ${g.imagery}`].filter(Boolean).join("\n");
      return ok({ course_id, kit: kitSummary(kit), contrast: { pass: report.pass, adjustments: report.adjustments } }, `Applied "${kit.name}" to the course. Use render_preview to see it.${voice ? `\n\nWrite and choose images in the brand's voice:\n${voice.slice(0, 1500)}` : ""}`);
    },
  );

  tool(
    "preview_brand_kit",
    { title: "Preview brand kit", description: "Screenshot a sample lesson styled with a brand kit, to check its colors, type and logo before applying it.", inputSchema: { kit_id: z.string(), mode: z.enum(["light", "dark"]).optional().describe("Default: the kit's mode") }, annotations: { readOnlyHint: true } },
    async ({ kit_id, mode }: { kit_id: string; mode?: "light" | "dark" }) => {
      const r = await getKit(kit_id);
      if (!r) return fail(`No brand kit with id ${kit_id}.`);
      const course = brandSampleCourse(mode ? { ...r.kit, mode } : r.kit, { id: r.id, version: r.version });
      const shot = await renderLesson(course, course.lessons[0]!.id, "desktop", 1);
      return { content: [{ type: "text", text: `${r.name}: sample lesson (section 1 of ${shot.sections}).` }, { type: "image", data: shot.data, mimeType: "image/jpeg" }] };
    },
  );

  tool(
    "delete_brand_kit",
    { title: "Delete brand kit", description: "Delete a brand kit for everyone. Courses already in this brand keep their look. Only the person who made it or an organization owner can (a locked kit: only an owner), and it can't be undone. Confirm with the user first.", inputSchema: { kit_id: z.string(), confirm_name: z.string().describe("The kit's exact name, as a safety check") }, annotations: { destructiveHint: true } },
    async ({ kit_id, confirm_name }: { kit_id: string; confirm_name: string }) => {
      const r = await getKit(kit_id);
      if (!r) return fail(`No brand kit with id ${kit_id}. Use list_brand_kits.`);
      if (r.name !== confirm_name) return fail(`confirm_name doesn't match. The kit is named "${r.name}".`);
      await deleteKit(user, kit_id);
      return ok({ deleted: kit_id });
    },
  );

  tool(
    "list_fonts",
    { title: "Find fonts", description: "Fonts for a theme or brand kit, by name: the organization's own font library (all of it without a query), the built-in families, and Google Fonts. Use a family's name in set_theme (brand.headingFont, bodyFont, uiFont) or a brand kit's heading_font and body_font. People add the organization's own fonts under Brand kits, because they confirm the license.", inputSchema: { query: z.string().max(100).default("") }, annotations: { readOnlyHint: true } },
    async ({ query }: { query: string }) => {
      const q = query.trim().toLowerCase();
      const { listFamilies } = await import("../../font-library");
      const { searchGoogleFonts } = await import("../../fonts");
      const { BUNDLED_FONTS } = await import("@carmia/design");
      const own = (await listFamilies()).filter((f) => f.name.toLowerCase().includes(q));
      const google = q.length > 1 ? await searchGoogleFonts(q, 14).catch(() => null) : [];
      return ok(
        {
          organization: own.map((f) => ({ family: f.name, kind: f.fallback, styles: f.faces.map((x) => `${x.weight}${x.style === "italic" ? " italic" : ""}`) })),
          built_in: BUNDLED_FONTS.map((f) => f.replace(/ Variable$/, "")).filter((f) => f.toLowerCase().includes(q)),
          google: (google ?? []).map((f) => ({ family: f.family, kind: f.category })),
        },
        google === null ? "Google Fonts couldn't be searched right now." : q ? undefined : "Give a query to search Google Fonts too.",
      );
    },
  );
}
