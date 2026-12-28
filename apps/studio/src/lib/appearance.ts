/**
 * The studio in light or dark: the choice made with the switch in the menu, kept in a cookie so the server sends the
 * right colors with the page (app/layout.tsx puts it on <html>, app/globals.css does the rest). Until there's a
 * choice, the studio looks the way the device is set.
 */
export const APPEARANCE_COOKIE = "cf_appearance";
export type Appearance = "light" | "dark";
export const asAppearance = (v: string | null | undefined): Appearance | undefined => (v === "light" || v === "dark" ? v : undefined);
