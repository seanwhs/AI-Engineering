/**
 * Catalog: seed manifest (public/content/manifest.json) + custom items
 * (localStorage metadata + IndexedDB blobs) merged into one library.
 */
import { deleteFile, newId, putFile } from "./db";

export type ItemType = "book" | "doc" | "comic" | "video" | "story";

export interface CatalogItem {
  id: string;
  type: ItemType;
  title: string;
  author?: string;
  description?: string;
  tags: string[];
  /** Seed items: path under /content. Custom items: "idb:<fileId>". */
  path?: string;
  /** Books: the editable .docx companion to the rendered .pdf at path. */
  downloadDocx?: string;
  /** For videos posted as external links (YouTube/Vimeo embeds). */
  url?: string;
  /** Comic image sets (paths). */
  images?: string[];
  sizeBytes?: number;
  addedAt: string;
  source: "seed" | "custom";
}

export interface SeedManifest {
  version: string;
  updatedAt: string;
  items: CatalogItem[];
}

const LS_CUSTOM = "aegis-library-custom-items-v1";
const LS_EXPORT_META = "aegis-library-export-info-v1";

export function loadSeedManifest(): Promise<SeedManifest> {
  return fetch(import.meta.env.BASE_URL + "content/manifest.json")
    .then((r) => {
      if (!r.ok) throw new Error(`manifest fetch ${r.status}`);
      return r.json() as Promise<SeedManifest>;
    })
    .catch(() => ({ version: "0", updatedAt: new Date().toISOString(), items: [] }));
}

export function loadCustomItems(): CatalogItem[] {
  try {
    const raw = localStorage.getItem(LS_CUSTOM);
    if (!raw) return [];
    const items = JSON.parse(raw) as CatalogItem[];
    return Array.isArray(items) ? items : [];
  } catch {
    return [];
  }
}

export function saveCustomItems(items: CatalogItem[]): void {
  localStorage.setItem(LS_CUSTOM, JSON.stringify(items));
}

export interface UploadEntry {
  file?: File;
  kind: ItemType;
  title: string;
  author?: string;
  description?: string;
  tags: string[];
  /** For videos added as links instead of files. */
  url?: string;
  /** Comic extras: additional image files forming an image set. */
  extraFiles?: File[];
}

export async function addUpload(entry: UploadEntry): Promise<CatalogItem> {
  const id = newId("c");
  const item: CatalogItem = {
    id,
    type: entry.kind,
    title: entry.title || entry.file?.name || "Untitled",
    author: entry.author,
    description: entry.description,
    tags: entry.tags,
    addedAt: new Date().toISOString(),
    source: "custom",
  };
  if (entry.url) {
    item.url = entry.url;
  }
  if (entry.file) {
    const file = entry.file;
    const stored = {
      id,
      name: file.name,
      mime: file.type || guessMime(file.name),
      size: file.size,
      addedAt: item.addedAt,
      blob: file,
    };
    await putFile(stored);
    item.path = `idb:${id}`;
    item.sizeBytes = file.size;
  }
  if (entry.kind === "comic" && entry.extraFiles && entry.extraFiles.length > 0) {
    const ids: string[] = [];
    let i = 0;
    for (const f of entry.extraFiles) {
      const subId = `${id}-p${i}`;
      await putFile({
        id: subId,
        name: f.name,
        mime: f.type || guessMime(f.name),
        size: f.size,
        addedAt: item.addedAt,
        blob: f,
      });
      ids.push(`idb:${subId}`);
      i += 1;
    }
    item.images = ids;
  }
  const items = loadCustomItems();
  items.unshift(item);
  saveCustomItems(items);
  return item;
}

export async function removeCustomItem(id: string): Promise<void> {
  saveCustomItems(loadCustomItems().filter((i) => i.id !== id));
  await deleteFile(id).catch(() => undefined);
  await deleteFile(`${id}-p${0}`).catch(() => undefined);
}

export function mergeCatalog(seed: SeedManifest, custom: CatalogItem[]): CatalogItem[] {
  return [...custom, ...seed.items];
}

export interface ExportManifest {
  kind: "aegis-library-manifest";
  version: 1;
  exportedAt: string;
  items: CatalogItem[];
  note: string;
}

export function exportManifest(seed: SeedManifest): ExportManifest {
  const custom = loadCustomItems();
  localStorage.setItem(LS_EXPORT_META, new Date().toISOString());
  return {
    kind: "aegis-library-manifest",
    version: 1,
    exportedAt: new Date().toISOString(),
    items: custom,
    note:
      "Metadata for custom items only. Files live in browser IndexedDB. " +
      `Committed next to public/content/manifest.json (${seed.items.length} seed items, ` +
      "manifest v" + seed.version + "), this file repopulates the library on other machines.",
  };
}

export async function importManifest(manifest: ExportManifest): Promise<number> {
  if (manifest.kind !== "aegis-library-manifest" || !Array.isArray(manifest.items)) {
    throw new Error("Not an aegis-library-manifest file");
  }
  const existing = loadCustomItems();
  const byId = new Map(existing.map((i) => [i.id, i]));
  let added = 0;
  for (const item of manifest.items) {
    if (!byId.has(item.id)) {
      byId.set(item.id, { ...item, source: "custom" });
      added += 1;
    }
  }
  saveCustomItems([...byId.values()]);
  return added;
}

export function guessMime(name: string): string {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  const table: Record<string, string> = {
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    pdf: "application/pdf",
    md: "text/markdown",
    txt: "text/plain",
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    gif: "image/gif",
    webp: "image/webp",
    mp4: "video/mp4",
    webm: "video/webm",
    json: "application/json",
  };
  return table[ext] ?? "application/octet-stream";
}

export const TYPE_META: Record<ItemType, { label: string; emoji: string; accent: string }> = {
  book: { label: "Books", emoji: "📘", accent: "text-aegis-300" },
  doc: { label: "Docs", emoji: "📄", accent: "text-sky-300" },
  comic: { label: "Comics", emoji: "🎨", accent: "text-fuchsia-300" },
  video: { label: "Videos", emoji: "🎬", accent: "text-amber-300" },
  story: { label: "Stories", emoji: "✨", accent: "text-emerald-300" },
};
