import { z } from "zod";
import { BLOCK_CATALOG } from "./catalog.ts";
import { ColumnWidth, Entrance, HexColor, Padding, Surface } from "./primitives.ts";

/**
 * A block type's starting look (Rise's block defaults): the variant and style new blocks of that type get.
 * Every field is optional: only what's set is applied.
 */
export const BlockDefault = z
  .object({
    variant: z.string().optional().describe("The variant new blocks of this type start as"),
    surface: Surface.optional(),
    background: HexColor.optional().describe("A custom background colour instead of a surface"),
    width: ColumnWidth.optional(),
    paddingTop: Padding.optional(),
    paddingBottom: Padding.optional(),
    headingSpacing: z.enum(["S", "M", "L"]).optional(),
    corners: z.enum(["theme", "square", "rounded"]).optional(),
    entrance: Entrance.optional(),
  })
  .strict();
export type BlockDefault = z.infer<typeof BlockDefault>;

export const BlockDefaults = z
  .record(z.string(), BlockDefault)
  .superRefine((all, ctx) => {
    for (const [type, d] of Object.entries(all)) {
      const entry = (BLOCK_CATALOG as Record<string, { variants: Record<string, string> }>)[type];
      if (!entry) ctx.addIssue({ code: "custom", path: [type], message: `Unknown block type "${type}"` });
      else if (d.variant !== undefined && !(d.variant in entry.variants)) ctx.addIssue({ code: "custom", path: [type, "variant"], message: `"${d.variant}" isn't a ${type} variant (${Object.keys(entry.variants).join(", ")})` });
    }
  })
  .describe("Per block type: the variant and style new blocks start with (keys are block types)");
export type BlockDefaults = z.infer<typeof BlockDefaults>;

type StyledBlock = { type: string; variant?: string; style?: Record<string, unknown> };

/**
 * A new block with its type's defaults. The block's own style always wins over a default. The variant:
 * "replace" for a starter block (its variant is only a placeholder), "fill" to set it only when missing.
 */
export function withBlockDefaults<B extends StyledBlock>(block: B, defaults: BlockDefaults | undefined, variant: "replace" | "fill"): B {
  const d = defaults?.[block.type];
  if (!d) return block;
  const { variant: v, ...style } = d;
  const useVariant = v !== undefined && (variant === "replace" || block.variant === undefined);
  return { ...block, ...(useVariant && { variant: v }), style: { ...style, ...block.style } };
}

/** Make existing blocks match their type's defaults (style fields and variant that the defaults set). */
export function restyleToDefaults<B extends StyledBlock>(block: B, defaults: BlockDefaults | undefined): B {
  const d = defaults?.[block.type];
  if (!d) return block;
  const { variant: v, ...style } = d;
  return { ...block, ...(v !== undefined && { variant: v }), style: { ...block.style, ...style } };
}
