/** The debug bundle, kept in the extension's IndexedDB between the worker and the debug page. */
const DB = "carmia-capture-debug";

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore("bundles");
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

export type Bundle = Record<string, Uint8Array>;

export async function putBundle(b: Bundle) {
  const db = await open();
  await new Promise<void>((res, rej) => {
    const t = db.transaction("bundles", "readwrite");
    t.objectStore("bundles").put(b, "latest");
    t.oncomplete = () => res();
    t.onerror = () => rej(t.error);
  });
  db.close();
}

export async function takeBundle(): Promise<Bundle | null> {
  const db = await open();
  const b = await new Promise<Bundle | null>((res, rej) => {
    const t = db.transaction("bundles", "readwrite");
    const s = t.objectStore("bundles");
    const g = s.get("latest");
    g.onsuccess = () => {
      res((g.result as Bundle | undefined) ?? null);
      s.delete("latest");
    };
    g.onerror = () => rej(g.error);
  });
  db.close();
  return b;
}
