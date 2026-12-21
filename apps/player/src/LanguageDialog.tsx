import { useT } from "@carmia/blocks";
import { motion, useMotionTokens } from "@carmia/motion";
import { textDirection } from "@carmia/schema/labels";
import { Check, Globe, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { progressNotIn } from "./languages.ts";
import type { LanguageOption } from "./Languages.tsx";

/**
 * The language picker of a multi-language package: at first launch (the browser's language preselected,
 * no way out without a language) and from the course menu. Each language is named in itself and marked
 * with its own lang and dir, so screen readers pronounce it properly. Loaded only when shown.
 */
export function LanguageDialog({ options, current, launch, done, onChoose, onClose }: { options: LanguageOption[]; current: string; launch: boolean; done: string[]; onChoose: (locale: string) => void; onClose: () => void }) {
  const t = useT();
  const { tokens, reduced } = useMotionTokens();
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    box.current?.querySelector<HTMLElement>('[aria-current="true"]')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab" && box.current) {
        const f = [...box.current.querySelectorAll<HTMLElement>("button")];
        const [a, z] = [f[0], f[f.length - 1]];
        if (e.shiftKey && document.activeElement === a) (e.preventDefault(), z?.focus());
        else if (!e.shiftKey && document.activeElement === z) (e.preventDefault(), a?.focus());
      }
      // Arrow keys move through the list, as in a menu.
      if ((e.key === "ArrowDown" || e.key === "ArrowUp") && box.current) {
        const items = [...box.current.querySelectorAll<HTMLElement>(".cf-langs__list button")];
        const i = items.indexOf(document.activeElement as HTMLElement);
        if (i < 0) return;
        e.preventDefault();
        items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
      }
    };
    addEventListener("keydown", onKey);
    return () => {
      removeEventListener("keydown", onKey);
      if (opener?.isConnected) opener.focus();
    };
  }, [onClose]);

  return (
    <div className="cf-langs" onMouseDown={(e) => !launch && e.target === e.currentTarget && onClose()}>
      <motion.div
        className="cf-langs__box"
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cf-langs-title"
        data-surface="raised"
        initial={reduced ? { opacity: 0 } : { opacity: 0, y: tokens.distance }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: tokens.durationBase, ease: tokens.ease }}
      >
        <div className="cf-langs__head">
          <Globe size="1.15em" aria-hidden />
          <h2 id="cf-langs-title">{t("chooseLanguage")}</h2>
          {!launch && (
            <button className="cf-iconbtn" onClick={onClose} aria-label={t("dismiss")}>
              <X size="1.1em" />
            </button>
          )}
        </div>
        <ul className="cf-langs__list">
          {options.map((o) => {
            const missing = o.locale === current ? 0 : progressNotIn(o.course, done).length;
            return (
              <li key={o.locale}>
                <button aria-current={o.locale === current ? "true" : undefined} onClick={() => onChoose(o.locale)} lang={o.locale} dir={textDirection(o.locale)}>
                  <span className="cf-langs__name">{o.name}</span>
                  <span className="cf-langs__title">{o.course.title}</span>
                  {missing > 0 && <span className="cf-langs__note">{t("languageProgressDiffers")}</span>}
                  {o.locale === current && <Check size="1.1em" className="cf-langs__check" aria-hidden />}
                </button>
              </li>
            );
          })}
        </ul>
      </motion.div>
    </div>
  );
}
