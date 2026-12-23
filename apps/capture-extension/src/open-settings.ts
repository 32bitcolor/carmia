/** The settings page (static/settings.html), at one of its sections. One tab at a time: an open one comes to the front. */
export type SettingsSection = "capturing" | "shortcuts" | "connection" | "sites" | "compatibility" | "help" | "about";

export async function openSettings(section: SettingsSection) {
  const page = chrome.runtime.getURL("settings.html");
  const url = `${page}#${section}`;
  const [open] = await chrome.tabs.query({ url: `${page}*` }).catch(() => []);
  if (open?.id === undefined) return void (await chrome.tabs.create({ url }));
  await chrome.tabs.update(open.id, { url, active: true });
  await chrome.windows.update(open.windowId, { focused: true }).catch(() => {});
}
