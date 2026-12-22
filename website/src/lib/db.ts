/**
 * Client-side persistence for the content library.
 * - Custom item FILES (blobs) live in IndexedDB (store: "files").
 * - Custom item METADATA + library preferences live in localStorage.
 * Both survive page reloads; export/import produces a JSON manifest that can
 * be committed back to the repository (public/content/manifest.custom.json)
 * for static redeploys - see README.md "Upload workflow".
 */

const DB_NAME = "aegis-library";
const DB_VERSION = 1;
const STORE_FILES = "files";

export interface StoredFile {
  id: string;
  name: string;
  mime: string;
  size: number;
  addedAt: string;
  blob: Blob;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_FILES)) {
        db.createObjectStore(STORE_FILES, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
  });
  return dbPromise;
}

function tx(store: string, mode: IDBTransactionMode): Promise<IDBObjectStore> {
  return openDb().then((db) => {
    const t = db.transaction(store, mode);
    return t.objectStore(store);
  });
}

function requestToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB request failed"));
  });
}

export async function putFile(file: StoredFile): Promise<void> {
  const store = await tx(STORE_FILES, "readwrite");
  await requestToPromise(store.put(file));
}

export async function getFile(id: string): Promise<StoredFile | undefined> {
  const store = await tx(STORE_FILES, "readonly");
  return requestToPromise(store.get(id));
}

export async function deleteFile(id: string): Promise<void> {
  const store = await tx(STORE_FILES, "readwrite");
  await requestToPromise(store.delete(id));
}

export async function listFiles(): Promise<StoredFile[]> {
  const store = await tx(STORE_FILES, "readonly");
  return requestToPromise(store.getAll());
}

export function newId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
