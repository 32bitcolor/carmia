/** What people expect of a menu's keys: arrows (around the ends), Home and End, Escape and Tab to leave. For the popup's menu and the bar's. */
export const menuItems = (menu: Element) => [...menu.querySelectorAll<HTMLElement>('[role="menuitem"]')].filter((x) => !x.hidden && !(x as HTMLButtonElement).disabled);

export function menuKeys(menu: HTMLElement, close: () => void) {
  menu.addEventListener("keydown", (e) => {
    const items = menuItems(menu);
    const at = items.indexOf((menu.getRootNode() as Document | ShadowRoot).activeElement as HTMLElement);
    const to = ({ ArrowDown: at + 1, ArrowUp: at < 0 ? -1 : at - 1, Home: 0, End: -1 } as Record<string, number>)[e.key];
    if (to !== undefined) items.at(to % items.length)?.focus();
    else if (e.key === "Escape") e.stopPropagation(), close();
    else if (e.key === "Tab") return close();
    else return;
    e.preventDefault();
  });
}
