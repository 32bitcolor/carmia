/**
 * Captures that couldn't be saved because their collection was deleted in Carmia while capturing. They wait in the
 * extension's own storage (the worker's memory goes after half a minute) until someone says where they should go.
 */
const DB = "carmia-capture-waiting";
const STORE = "captures";

export interface WaitingCapture {
  /** The request's body, exactly as it was sent. Its files are in Carmia already. */
  body: string | Blob;
  headers: Record<string, string>;
  shown: { ref?: string; url: string; title: string };
}

async function withStore<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await new Promise<IDBDatabase>((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { autoIncrement: true });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  try {
    return await new Promise<T>((res, rej) => {
      const t = db.transaction(STORE, mode);
      const r = work(t.objectStore(STORE));
      t.oncomplete = () => res(r.result);
      t.onerror = t.onabort = () => rej(t.error);
    });
  } finally {
    db.close();
  }
}

/** Keep one, and say how many are waiting now. */
export async function keepWaiting(c: WaitingCapture): Promise<number> {
  await withStore("readwrite", (s) => s.add(c));
  return withStore("readonly", (s) => s.count());
}
/** Oldest first. */
export const waitingKeys = () => withStore("readonly", (s) => s.getAllKeys());
export const readWaiting = (key: IDBValidKey) => withStore<WaitingCapture | undefined>("readonly", (s) => s.get(key));
export const dropWaiting = (key: IDBValidKey) => withStore("readwrite", (s) => s.delete(key));
export const clearWaiting = () => withStore("readwrite", (s) => s.clear()).catch(() => {});
