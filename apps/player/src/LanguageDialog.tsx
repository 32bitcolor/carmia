import { useT } from "@carmia/blocks";
import { motion, useMotionTokens } from "@carmia/motion";
import { textDirection } from "@carmia/schema/labels";
import { Check, Globe, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { progressNotIn } from "./languages.ts";
import { builtinFor, type LanguageOption } from "./Languages.tsx";

/** Built-in wording for translations made before the picker existed (see LANGUAGE_WORD in Languages.tsx). */
const PICKER: Record<string, { chooseLanguage: string; languageProgressDiffers: string }> = {
  fr: { chooseLanguage: "Choisissez votre langue", languageProgressDiffers: "Certaines leçons que vous avez terminées ne sont pas disponibles dans cette langue." },
  de: { chooseLanguage: "Wählen Sie Ihre Sprache", languageProgressDiffers: "Einige Lektionen, die Sie abgeschlossen haben, gibt es in dieser Sprache nicht." },
  es: { chooseLanguage: "Elige tu idioma", languageProgressDiffers: "Algunas lecciones que completaste no están disponibles en este idioma." },
  it: { chooseLanguage: "Scegli la tua lingua", languageProgressDiffers: "Alcune lezioni che hai completato non sono disponibili in questa lingua." },
  pt: { chooseLanguage: "Escolha seu idioma", languageProgressDiffers: "Algumas lições que você concluiu não estão disponíveis neste idioma." },
  nl: { chooseLanguage: "Kies je taal", languageProgressDiffers: "Sommige lessen die je hebt afgerond, zijn niet in deze taal beschikbaar." },
  sv: { chooseLanguage: "Välj språk", languageProgressDiffers: "Vissa lektioner som du har slutfört finns inte på det här språket." },
  da: { chooseLanguage: "Vælg dit sprog", languageProgressDiffers: "Nogle lektioner, du har gennemført, findes ikke på dette sprog." },
  nb: { chooseLanguage: "Velg språk", languageProgressDiffers: "Noen leksjoner du har fullført, finnes ikke på dette språket." },
  fi: { chooseLanguage: "Valitse kieli", languageProgressDiffers: "Osa suorittamistasi oppitunneista ei ole saatavilla tällä kielellä." },
  pl: { chooseLanguage: "Wybierz język", languageProgressDiffers: "Niektóre ukończone lekcje nie są dostępne w tym języku." },
  cs: { chooseLanguage: "Vyberte jazyk", languageProgressDiffers: "Některé lekce, které jste dokončili, nejsou v tomto jazyce k dispozici." },
  ru: { chooseLanguage: "Выберите язык", languageProgressDiffers: "Некоторых пройденных вами уроков нет на этом языке." },
  uk: { chooseLanguage: "Виберіть мову", languageProgressDiffers: "Деяких пройдених вами уроків немає цією мовою." },
  tr: { chooseLanguage: "Dilinizi seçin", languageProgressDiffers: "Tamamladığınız bazı dersler bu dilde mevcut değil." },
  ar: { chooseLanguage: "اختر لغتك", languageProgressDiffers: "بعض الدروس التي أكملتها غير متوفرة بهذه اللغة." },
  he: { chooseLanguage: "בחרו שפה", languageProgressDiffers: "חלק מהשיעורים שסיימתם אינם זמינים בשפה זו." },
  ja: { chooseLanguage: "言語を選択してください", languageProgressDiffers: "修了したレッスンの一部は、この言語では利用できません。" },
  zh: { chooseLanguage: "选择语言", languageProgressDiffers: "您已完成的部分课程没有此语言版本。" },
  "zh-hant": { chooseLanguage: "選擇語言", languageProgressDiffers: "您已完成的部分課程沒有此語言版本。" },
  ko: { chooseLanguage: "언어를 선택하세요", languageProgressDiffers: "완료한 레슨 중 일부는 이 언어로 제공되지 않습니다." },
  hi: { chooseLanguage: "अपनी भाषा चुनें", languageProgressDiffers: "आपके द्वारा पूरे किए गए कुछ पाठ इस भाषा में उपलब्ध नहीं हैं।" },
  id: { chooseLanguage: "Pilih bahasa Anda", languageProgressDiffers: "Beberapa pelajaran yang sudah Anda selesaikan tidak tersedia dalam bahasa ini." },
  vi: { chooseLanguage: "Chọn ngôn ngữ của bạn", languageProgressDiffers: "Một số bài học bạn đã hoàn thành không có bằng ngôn ngữ này." },
  th: { chooseLanguage: "เลือกภาษาของคุณ", languageProgressDiffers: "บทเรียนบางบทที่คุณเรียนจบแล้วไม่มีในภาษานี้" },
};
PICKER.no = PICKER.nb!;
// Nynorsk has its own forms (vel, nokre, finst), not Bokmål's.
PICKER.nn = { chooseLanguage: "Vel språk", languageProgressDiffers: "Nokre leksjonar du har fullført, finst ikkje på dette språket." };

/**
 * The language picker of a multi-language package: at first launch (the browser's language preselected,
 * no way out without a language) and from the course menu. Each language is named in itself and marked
 * with its own lang and dir, so screen readers pronounce it properly. Loaded only when shown.
 */
export function LanguageDialog({ options, current, launch, done, onChoose, onClose }: { options: LanguageOption[]; current: string; launch: boolean; done: string[]; onChoose: (locale: string) => void; onClose: () => void }) {
  const t = useT();
  const { tokens, reduced } = useMotionTokens();
  const box = useRef<HTMLDivElement>(null);
  // The course's own labels win; else the built-in wording for its language; else English.
  const own = options.find((o) => o.locale === current)?.course.labels;
  const builtin = builtinFor(PICKER, current);
  const label = (k: "chooseLanguage" | "languageProgressDiffers") => (own?.[k] ? t(k) : (builtin?.[k] ?? t(k)));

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
          <h2 id="cf-langs-title">{label("chooseLanguage")}</h2>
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
                  {missing > 0 && (
                    // In the language the learner is reading now, not the button's.
                    <span className="cf-langs__note" lang={current} dir={textDirection(current)}>
                      {label("languageProgressDiffers")}
                    </span>
                  )}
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
