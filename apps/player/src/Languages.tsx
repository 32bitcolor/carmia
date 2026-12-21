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

/**
 * Built-in wording for the language switch, for translations made before it existed (they carry no
 * labels.language yet, so they'd show the English word). A translation's own label always wins. Keyed by
 * language (and zh-hant for Traditional Chinese).
 */
const LANGUAGE_WORD: Record<string, string> = {
  fr: "Langue", de: "Sprache", es: "Idioma", it: "Lingua", pt: "Idioma", nl: "Taal", sv: "Språk", da: "Sprog", nb: "Språk", no: "Språk", nn: "Språk",
  fi: "Kieli", pl: "Język", cs: "Jazyk", ru: "Язык", uk: "Мова", tr: "Dil", ar: "اللغة", he: "שפה", ja: "言語", zh: "语言", "zh-hant": "語言",
  ko: "언어", hi: "भाषा", id: "Bahasa", vi: "Ngôn ngữ", th: "ภาษา",
};

/** A built-in entry for a locale: the exact tag, Traditional Chinese, else the base language. */
export function builtinFor<T>(table: Record<string, T>, locale: string): T | undefined {
  const l = locale.toLowerCase();
  const base = l.split("-")[0]!;
  return table[l] ?? (base === "zh" && /-(hant|tw|hk|mo)\b/.test(l) ? table["zh-hant"] : undefined) ?? table[base];
}

/** The "Language" entry in the course menu and display settings (multi-language packages only). */
export function LanguageButton({ className = "cf-pref" }: { className?: string }) {
  const t = useT();
  const ctx = useContext(LanguageContext);
  if (!ctx) return null;
  const now = ctx.options.find((o) => o.locale === ctx.current);
  const word = now?.course.labels?.language ? t("language") : (builtinFor(LANGUAGE_WORD, ctx.current) ?? t("language"));
  return (
    <button className={className} onClick={ctx.open} data-cf-language="" aria-haspopup="dialog">
      <Globe size="1em" aria-hidden />
      <span>
        {word}: <bdi lang={now?.locale}>{now?.name}</bdi>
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
