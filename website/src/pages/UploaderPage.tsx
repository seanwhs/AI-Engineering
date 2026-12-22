import { useRef, useState } from "react";
import { Download, FileUp, Image as ImageIcon, LinkIcon, Trash2, UploadCloud } from "lucide-react";
import {
  Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label,
  Select, Separator, Textarea,
} from "@/components/ui/core";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/overlays";
import type { Route } from "@/App";
import {
  TYPE_META, addUpload, exportManifest, importManifest, loadSeedManifest,
  removeCustomItem, type ExportManifest, type ItemType, type UploadEntry,
} from "@/lib/catalog";
import { loadCustomItems } from "@/lib/catalog";
import { formatBytes } from "@/lib/utils";

interface Props {
  navigate: (r: Route) => void;
  onChanged: () => void;
}

const KIND_HINTS: Record<ItemType, string> = {
  book: ".docx / .pdf — shown with download buttons and an outline",
  doc: ".md / .txt — rendered in-app with syntax highlighting",
  comic: "images (.png/.jpg/.webp) — paged viewer, extra files become an image set",
  video: ".mp4/.webm file, or paste an external link below",
  story: ".md — rendered as a story with markdown styling",
};

export default function UploaderPage({ navigate, onChanged }: Props) {
  const [kind, setKind] = useState<ItemType>("doc");
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [description, setDescription] = useState("");
  const [tags, setTags] = useState("");
  const [url, setUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [extraFiles, setExtraFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const customItems = loadCustomItems();

  const reset = () => {
    setTitle("");
    setAuthor("");
    setDescription("");
    setTags("");
    setUrl("");
    setFile(null);
    setExtraFiles([]);
  };

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const first = files[0];
    setFile(first);
    if (!title) setTitle(first.name.replace(/\.[^.]+$/, ""));
    // comic: treat every additional image as a page of the set
    if (kind === "comic" && files.length > 1) {
      setExtraFiles(Array.from(files).slice(1));
    }
  };

  const submit = async () => {
    setError(null);
    setMessage(null);
    if (!file && !(kind === "video" && url)) {
      setError("Attach a file first (or add a video link for videos).");
      return;
    }
    setBusy(true);
    try {
      const entry: UploadEntry = {
        file: file ?? undefined,
        kind,
        title: title.trim() || file?.name || "Untitled",
        author: author.trim() || undefined,
        description: description.trim() || undefined,
        tags: tags.split(/[,\s]+/).map((t) => t.replace(/^#/, "")).filter(Boolean),
        url: url.trim() || undefined,
        extraFiles: extraFiles.length > 0 ? extraFiles : undefined,
      };
      await addUpload(entry);
      setMessage(`Added "${entry.title}" to your library. It is saved in this browser (IndexedDB).`);
      reset();
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  };

  const doExport = () => {
    loadSeedManifest().then((seed) => {
      const manifest = exportManifest(seed);
      const blob = new Blob([JSON.stringify(manifest, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "manifest.custom.json";
      a.click();
      URL.revokeObjectURL(a.href);
      setMessage("Exported manifest.custom.json — commit it next to public/content/manifest.json and redeploy to share your library.");
    });
  };

  const doImport = async (f: File) => {
    try {
      const parsed = JSON.parse(await f.text()) as ExportManifest;
      const added = await importManifest(parsed);
      setMessage(`Imported ${added} item(s) into the library.`);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import failed - is this an exported manifest file?");
    }
  };

  return (
    <div className="container-page py-10">
      <Badge variant="accent">Dynamic Content Uploader</Badge>
      <h1 className="mt-3 text-2xl font-bold text-white sm:text-3xl">Add content to your library</h1>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">
        Files are stored client-side in <b className="text-slate-200">IndexedDB</b>; metadata in
        localStorage. Because GitHub Pages is static hosting, use{" "}
        <b className="text-slate-200">Export manifest</b> to produce a JSON file you can commit
        back to the repository and redeploy - the full workflow is in the README.
      </p>

      <div className="mt-8 grid gap-6 lg:grid-cols-5">
        {/* Upload form */}
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>New item</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="kind">Type</Label>
                <Select id="kind" value={kind} onChange={(e) => setKind(e.target.value as ItemType)}>
                  {(Object.keys(TYPE_META) as ItemType[]).map((t) => (
                    <option key={t} value={t}>
                      {TYPE_META[t].emoji} {TYPE_META[t].label}
                    </option>
                  ))}
                </Select>
                <p className="mt-1 text-[11px] text-slate-500">{KIND_HINTS[kind]}</p>
              </div>
              <div>
                <Label htmlFor="title">Title</Label>
                <Input
                  id="title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Fee Policy 2026 (annotated)"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="author">Author (optional)</Label>
                <Input id="author" value={author} onChange={(e) => setAuthor(e.target.value)} placeholder="Sean Wong" />
              </div>
              <div>
                <Label htmlFor="tags">Tags (comma-separated)</Label>
                <Input id="tags" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="rag, security, lesson" />
              </div>
            </div>

            <div>
              <Label htmlFor="description">Description (optional)</Label>
              <Textarea
                id="description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="One or two sentences shown in the library card."
              />
            </div>

            {kind === "video" && (
              <div>
                <Label htmlFor="url">Video link (YouTube / Vimeo / Loom) — optional if uploading a file</Label>
                <div className="flex items-center gap-2">
                  <LinkIcon className="h-4 w-4 text-slate-500" />
                  <Input id="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://youtube.com/watch?v=..." />
                </div>
              </div>
            )}

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                handleFiles(e.dataTransfer.files);
              }}
              className={
                "rounded-2xl border-2 border-dashed p-8 text-center transition-colors " +
                (dragging ? "border-aegis-glow bg-aegis-glow/5" : "border-aegis-800 bg-ink-900/60")
              }
            >
              <UploadCloud className="mx-auto h-10 w-10 text-aegis-glow" />
              <p className="mt-2 text-sm text-slate-300">
                Drag & drop {kind === "comic" ? "images (first = page 1)" : "a file"} here, or
              </p>
              <input
                ref={fileInput}
                type="file"
                className="hidden"
                multiple={kind === "comic"}
                accept={kind === "book" ? ".docx,.pdf" : kind === "doc" ? ".md,.txt" : kind === "comic" ? "image/*" : kind === "video" ? "video/mp4,video/webm" : ".md,.txt"}
                onChange={(e) => handleFiles(e.target.files)}
              />
              <Button variant="outline" size="sm" className="mt-3" onClick={() => fileInput.current?.click()}>
                <FileUp className="h-4 w-4" /> Choose file{kind === "comic" ? "s" : ""}
              </Button>
              {file && (
                <p className="mt-3 text-xs text-slate-400">
                  Attached: <span className="text-aegis-200">{file.name}</span> ({formatBytes(file.size)})
                  {extraFiles.length > 0 && <> + {extraFiles.length} more page(s)</>}
                </p>
              )}
            </div>

            {error && <p className="text-sm text-rose-300">{error}</p>}
            {message && <p className="text-sm text-emerald-300">{message}</p>}

            <div className="flex flex-wrap gap-2">
              <Button onClick={submit} disabled={busy}>
                {busy ? "Saving…" : "Add to library"}
              </Button>
              <Button variant="ghost" onClick={reset}>Clear form</Button>
            </div>
          </CardContent>
        </Card>

        {/* Persist & share */}
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Persist & share</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-slate-400">
              <p>
                Custom items live in <b className="text-slate-200">this browser</b>. To move the
                library to another machine or share it via the repo:
              </p>
              <ol className="list-decimal space-y-2 pl-5 text-slate-300">
                <li>
                  <Button size="sm" variant="outline" onClick={doExport}>
                    <Download className="h-4 w-4" /> Export manifest
                  </Button>{" "}
                  → saves <code className="text-aegis-200">manifest.custom.json</code>
                </li>
                <li>Commit it at <code className="text-aegis-200">website/public/content/manifest.custom.json</code></li>
                <li>Redeploy (GitHub Actions workflow) — anyone importing it gets your catalog</li>
              </ol>
              <Separator />
              <Label htmlFor="import">Import a manifest</Label>
              <Input
                id="import"
                type="file"
                accept=".json"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) doImport(f);
                }}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Your custom items ({customItems.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {customItems.length === 0 ? (
                <p className="text-sm text-slate-500">Nothing uploaded yet.</p>
              ) : (
                customItems.map((item) => (
                  <div key={item.id} className="flex items-center justify-between gap-2 rounded-xl border border-aegis-800 bg-ink-900 px-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm text-slate-200">
                        {TYPE_META[item.type].emoji} {item.title}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {item.sizeBytes ? formatBytes(item.sizeBytes) : "link item"}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button variant="ghost" size="sm" onClick={() => navigate({ name: "reader", item })}>
                        Open
                      </Button>
                      <Dialog>
                        <DialogTrigger asChild>
                          <Button variant="ghost" size="icon" aria-label={`Remove ${item.title}`}>
                            <Trash2 className="h-4 w-4 text-rose-400" />
                          </Button>
                        </DialogTrigger>
                        <DialogContent>
                          <DialogTitle>Remove "{item.title}"?</DialogTitle>
                          <DialogDescription>
                            This deletes the file from this browser's IndexedDB. Exported manifests
                            already shared are unaffected.
                          </DialogDescription>
                          <div className="mt-4 flex justify-end gap-2">
                            <DialogTrigger asChild>
                              <Button variant="ghost" size="sm">Cancel</Button>
                            </DialogTrigger>
                            <Button
                              variant="danger"
                              size="sm"
                              onClick={async () => {
                                await removeCustomItem(item.id);
                                onChanged();
                              }}
                            >
                              Remove
                            </Button>
                          </div>
                        </DialogContent>
                      </Dialog>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardContent className="text-xs text-slate-500">
              <ImageIcon className="mb-1 inline h-3.5 w-3.5" /> Comics support image sets: pick
              multiple files and page through them in the reader.
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
