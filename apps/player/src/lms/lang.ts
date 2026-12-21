/**
 * The language of the course text the learner is reading, for xAPI and cmi5 language maps ("name": { "fr": … }).
 * A course in the default "en" keeps "en-US", as every statement before multi-language packages did, so an LRS
 * doesn't see one activity under two keys. The tracker sets it at launch and whenever the learner switches language.
 */
let current = "en-US";
export const xapiTag = (locale?: string) => (!locale || locale.toLowerCase() === "en" ? "en-US" : locale);
export function setContentLanguage(locale?: string) {
  current = xapiTag(locale);
}
export const contentLanguage = () => current;
/** A one-entry language map in the current content language (or `tag`). */
export const langMap = (text: string, tag = current) => ({ [tag]: text });
