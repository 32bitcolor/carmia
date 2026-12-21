import { useT } from "@carmia/blocks";
import type { Course } from "@carmia/schema";
import { Globe } from "lucide-react";
import { createContext, lazy, Suspense, useContext } from "react";

// The picker loads only in multi-language packages, when it's shown.
const LanguageDialog = lazy(() => import("./LanguageDialog.tsx").then((m) => ({ default: m.LanguageDialog })));

export interface LanguageOption {
  locale: string;
  /** The language's name in that language. */
  name: string;
  course: Course;
}

export interface LanguageState {
  options: LanguageOption[];
  current: string;
  /** "launch": the first-launch picker (no way to dismiss without a language); "menu": opened by the learner. */
  picking: "launch" | "menu" | null;
  open(): void;
  choose(locale: string): void;
  close(): void;
  /** Lessons the learner has finished (to point out progress another language doesn't have). */
  done(): string[];
}

export const LanguageContext = createContext<LanguageState | null>(null);

/** The "Language" entry in the course menu and display settings (multi-language packages only). */
export function LanguageButton({ className = "cf-pref" }: { className?: string }) {
  const t = useT();
  const ctx = useContext(LanguageContext);
  if (!ctx) return null;
  const now = ctx.options.find((o) => o.locale === ctx.current);
  return (
    <button className={className} onClick={ctx.open} data-cf-language="" aria-haspopup="dialog">
      <Globe size="1em" aria-hidden />
      <span>
        {t("language")}: <span lang={now?.locale}>{now?.name}</span>
      </span>
    </button>
  );
}

/** Where the picker appears, inside the course's theme. */
export function LanguageLayer() {
  const ctx = useContext(LanguageContext);
  if (!ctx?.picking) return null;
  return (
    <Suspense fallback={null}>
      <LanguageDialog options={ctx.options} current={ctx.current} launch={ctx.picking === "launch"} done={ctx.done()} onChoose={ctx.choose} onClose={ctx.close} />
    </Suspense>
  );
}
