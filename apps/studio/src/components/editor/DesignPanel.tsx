"use client";

import type { ThemeTokens } from "@carmia/design";
import type { BlockDefaults, Course } from "@carmia/schema";
import { Eye, Palette, X } from "lucide-react";
import type { ReactNode } from "react";
import { AnimationSettings, AuthorSettings, BlockDefaultsSettings, CoverSettings, FontSettings, FormatSettings, HeaderSettings, MicroLearnerSettings, NavigationSettings, TitleSlideSettings, useDesign } from "./design-sections";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3 border-b border-line px-4 py-4">
      <h3 className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-3">{title}</h3>
      {children}
    </section>
  );
}

/**
 * The course's design settings, like Rise's Theme panel: cover page,
 * navigation, lesson headers, fonts and block animation. Starter theme and
 * brand kit stay in the top bar's theme menu.
 */
export function DesignPanel({ course, theme, set, setBlockDefaults, onClose, onPreview, themePicker, onThemeMode }: { onThemeMode?: () => void; course: Course; theme: ThemeTokens; set: (patch: Record<string, unknown>) => void; setBlockDefaults: (defaults: BlockDefaults, applyTo?: string[]) => void; onClose: () => void; onPreview: () => void; themePicker?: ReactNode }) {
  const d = useDesign(course, theme, set, setBlockDefaults);
  const { micro, deck } = d;

  return (
    <aside aria-label="Design" className="flex min-h-0 flex-col border-l border-line bg-white">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-4 py-3">
        <h2 className="text-[14px] font-semibold">Design</h2>
        <div className="flex items-center gap-1">
          <button type="button" className="btn-ghost h-8 px-2 text-[12.5px]" onClick={onPreview} title="See the cover and navigation in Preview">
            <Eye size={14} /> Preview
          </button>
          <button type="button" className="btn-ghost h-8 px-2" aria-label="Close design" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {onThemeMode && (
          <div className="border-b border-line px-4 py-3">
            <button type="button" onClick={onThemeMode} className="flex w-full items-center gap-3 rounded-xl border border-line p-3 text-left transition hover:border-accent/50 hover:bg-accent/[0.03]">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent/10 text-accent" aria-hidden>
                <Palette size={17} />
              </span>
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold">Open Theme mode</span>
                <span className="block text-[12px] leading-snug text-ink-3">Themes, brand kits, colors and fonts, with a full-size live preview</span>
              </span>
            </button>
          </div>
        )}
        {/* Phones have no room for the theme menu in the top bar; it lives here instead. */}
        {themePicker && (
          <div className="border-b border-line px-4 py-3 sm:hidden">
            <p className="mb-1.5 text-[12.5px] font-semibold text-ink-2">Theme</p>
            {themePicker}
          </div>
        )}
        <Section title="Format">
          <FormatSettings d={d} />
        </Section>

        {deck ? (
          <Section title="Title slide">
          <TitleSlideSettings d={d} />
        </Section>
        ) : micro ? (
          <Section title="Learners">
          <MicroLearnerSettings d={d} />
        </Section>
        ) : (
          <>
        <Section title="Cover page">
          <CoverSettings d={d} />
        </Section>

        <Section title="Navigation">
          <NavigationSettings d={d} />
        </Section>

          </>
        )}

        <Section title={micro ? "Page header" : "Lesson headers"}>
          <HeaderSettings d={d} />
        </Section>

        <Section title="Author">
          <AuthorSettings d={d} />
        </Section>

        <Section title="Fonts">
          <FontSettings d={d} />
        </Section>

        <Section title="Blocks">
          <AnimationSettings d={d} />
        </Section>

        <Section title="Block defaults">
          <BlockDefaultsSettings d={d} />
        </Section>
      </div>
    </aside>
  );
}
