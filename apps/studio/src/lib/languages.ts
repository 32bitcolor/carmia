import { phraseLanguage } from "@carmia/schema/labels";

const CODES = "af sq am ar hy az eu be bn bs bg my ca zh-Hans zh-Hant hr cs da nl en et fil fi fr gl ka de el gu ht he hi hu is id ga it ja kn kk km ko ku ky lo la lv lt mk ms ml mt mi mr mn ne nb nn fa pl pt pt-BR pa ro ru gd sr sk sl so es sw sv ta te th tr uk ur uz vi cy xh yi yo zu".split(" ");

export interface Language {
  code: string;
  name: string;
}
/** A language's English name ("Canadian French"), or the code itself when it has none. */
export const languageName = (code: string) => {
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
};
let all: Language[] | null = null;
/** The languages offered by name, in order. */
export const languages = () => (all ??= CODES.map((code) => ({ code, name: languageName(code) })).sort((a, b) => a.name.localeCompare(b.name)));

/** Languages for what someone typed, best first: "fr" is French, not Afrikaans. Any other language works by its code. */
export function findLanguages(typed: string): Language[] {
  const want = typed.trim().toLowerCase();
  const rank = (l: Language) => (l.code.toLowerCase() === want ? 0 : l.name.toLowerCase().startsWith(want) ? 1 : 2);
  const found = languages().filter((l) => rank(l) < 2 || l.name.toLowerCase().includes(want)).sort((a, b) => rank(a) - rank(b));
  const code = want.length <= 11 ? phraseLanguage(typed) : null;
  if (code && !found.some((l) => l.code === code)) {
    const name = new Intl.DisplayNames(["en"], { type: "language", fallback: "none" }).of(code);
    if (name) found.push({ code, name });
  }
  return found;
}
