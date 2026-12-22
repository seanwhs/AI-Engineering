import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft, ChevronLeft, ChevronRight, Download, ExternalLink, FileText,
} from "lucide-react";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from "@/components/ui/core";
import { MarkdownView } from "@/components/MarkdownView";
import type { Route } from "@/App";
import { TYPE_META, type CatalogItem } from "@/lib/catalog";
import { getFile } from "@/lib/db";
import { cn, formatBytes, formatDate, withBase } from "@/lib/utils";

interface Props {
  navigate: (r: Route) => void;
  item: CatalogItem;
}

/** Resolve an item path ("idb:<fileId>" or public path) to a fetchable URL. */
function useItemUrl(item: CatalogItem, path?: string): string | undefined {
  const [url, setUrl] = useState<string | undefined>(undefined);
  useEffect(() => {
    if (!path) return undefined;
    if (path.startsWith("idb:")) {
      let revoke: string | undefined;
      getFile(path.slice(4)).then((f) => {
        if (f) {
          revoke = URL.createObjectURL(f.blob);
          setUrl(revoke);
        }
      });
      return () => {
        if (revoke) URL.revokeObjectURL(revoke);
      };
    }
    setUrl(withBase(path));
    return undefined;
  }, [path]);
  return url;
}

function useItemText(item: CatalogItem, path?: string): string | null {
  const url = useItemUrl(item, path);
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    if (!url) return undefined;
    let alive = true;
    fetch(url)
      .then((r) => r.text())
      .then((t) => {
        if (alive) setText(t);
      })
      .catch(() => {
        if (alive) setText("# Could not load this content\n\nThe file may have been removed from your browser storage.");
      });
    return () => {
      alive = false;
    };
  }, [url]);
  return text;
}

function BookOutline({ item }: { item: CatalogItem }) {
  const isMain = /main book/i.test(item.title) || /From Prompt to Production/i.test(item.title);
  const chapters = isMain
    ? [
        "Ch 1-3 · Foundations: the discipline, LLM mechanics, your environment",
        "Ch 4-6 · Contracts: prompts, context budgets, structured outputs & tools",
        "Ch 7-9 · Retrieval: chunking, embeddings, the production RAG pipeline",
        "Ch 10 · Agents: the bounded loop and least privilege",
        "Ch 11-13 · Hardening: evaluation gate, guard funnel, shipping",
        "Appendices · Glossary, decision cheat sheet, further reading",
      ]
    : [
        "Labs 1-3 · First call & ledger, prompt drills, context budget",
        "Labs 4-6 · Schemas & tools, chunking clinic, vector search",
        "Labs 7-9 · RAG assembly, agent loop, evaluation gate",
        "Labs 10-11 · Guardrail gauntlet, observability triage",
        "Capstone · The launch runway with signed worksheets",
        "Answer key · Complete worked solutions for every lab",
      ];
  return (
    <ul className="mt-3 space-y-2">
      {chapters.map((c) => (
        <li key={c} className="flex gap-2 text-sm text-slate-300">
          <span className="mt-0.5 text-aegis-glow">▸</span>
          {c}
        </li>
      ))}
    </ul>
  );
}

function ComicViewer({ item }: { item: CatalogItem }) {
  const paths = item.images && item.images.length > 0
    ? item.images
    : item.path
      ? [item.path]
      : [];
  const [index, setIndex] = useState(0);
  const current = paths[index];
  const url = useItemUrl(item, current);
  if (paths.length === 0) {
    return <p className="text-sm text-slate-400">This comic has no pages attached.</p>;
  }
  return (
    <div>
      <div className="flex items-center justify-center rounded-2xl border border-aegis-800 bg-ink-900 p-4">
        {url ? (
          <img src={url} alt={`${item.title} page ${index + 1}`} className="max-h-[70vh] w-auto max-w-full rounded-xl" />
        ) : (
          <div className="grid h-64 w-full place-items-center text-sm text-slate-500">Loading page…</div>
        )}
      </div>
      {paths.length > 1 && (
        <div className="mt-3 flex items-center justify-between">
          <Button variant="outline" size="sm" onClick={() => setIndex((i) => Math.max(0, i - 1))} disabled={index === 0}>
            <ChevronLeft className="h-4 w-4" /> Prev
          </Button>
          <span className="text-xs text-slate-400">
            Page {index + 1} of {paths.length}
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setIndex((i) => Math.min(paths.length - 1, i + 1))}
            disabled={index === paths.length - 1}
          >
            Next <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      )}
    </div>
  );
}

function VideoViewer({ item }: { item: CatalogItem }) {
  const url = useItemUrl(item, item.path);
  const isEmbed = item.url ? /youtube|youtu\.be|vimeo|loom/i.test(item.url) : false;
  if (isEmbed && item.url) {
    const embed = item.url
      .replace(/watch\?v=/, "embed/")
      .replace(/youtu\.be\//, "youtube.com/embed/")
      .replace(/vimeo\.com\/(\d+)/, "player.vimeo.com/video/$1");
    return (
      <div className="aspect-video w-full overflow-hidden rounded-2xl border border-aegis-800 bg-black">
        <iframe
          src={embed}
          title={item.title}
          className="h-full w-full"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; picture-in-picture"
          allowFullScreen
        />
      </div>
    );
  }
  if (url) {
    return (
      // eslint-disable-next-line jsx-a11y/media-has-caption
      <video src={url} controls className="max-h-[70vh] w-full rounded-2xl border border-aegis-800 bg-black" />
    );
  }
  return (
    <div className="rounded-2xl border border-aegis-800 p-6 text-sm text-slate-400">
      {item.url ? (
        <a href={item.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 text-aegis-glow underline">
          Open the video link <ExternalLink className="h-4 w-4" />
        </a>
      ) : (
        "No video source attached."
      )}
    </div>
  );
}

export default function ReaderPage({ navigate, item }: Props) {
  const isDocLike =
    (item.type === "doc" || item.type === "story") && item.path && /\.(md|txt)$/i.test(item.path);
  const storyText = useItemText(item, isDocLike ? item.path : undefined);
  const downloadUrl = useItemUrl(item, item.path);
  const docxUrl = useItemUrl(item, item.downloadDocx);

  const meta = TYPE_META[item.type];

  return (
    <div className="container-page py-10">
      <Button variant="ghost" size="sm" onClick={() => navigate({ name: "library" })}>
        <ArrowLeft className="h-4 w-4" /> Back to library
      </Button>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Badge variant="accent">
          {meta.emoji} {meta.label}
        </Badge>
        <h1 className="text-2xl font-bold text-white sm:text-3xl">{item.title}</h1>
      </div>
      {item.description && <p className="mt-2 max-w-3xl text-sm text-slate-400">{item.description}</p>}
      <p className="mt-1 text-xs text-slate-500">
        {item.author ? `by ${item.author} · ` : ""}
        added {formatDate(item.addedAt)}
        {item.sizeBytes ? ` · ${formatBytes(item.sizeBytes)}` : ""}
        {item.tags.length > 0 ? ` · ${item.tags.map((t) => `#${t}`).join(" ")}` : ""}
      </p>

      <div className="mt-6">
        {item.type === "book" && (
          <div className="grid gap-6 lg:grid-cols-5">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Read & download</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-sm text-slate-400">
                  Open the PDF in this tab for reading, or download the original Word file for
                  editing and annotation.
                </p>
                {downloadUrl && /\.pdf$/i.test(item.path ?? "") && (
                  <a href={downloadUrl} target="_blank" rel="noreferrer">
                    <Button className="w-full justify-start">
                      <FileText className="h-4 w-4" /> Open PDF in a new tab
                    </Button>
                  </a>
                )}
                {docxUrl && (
                  <a href={docxUrl} download={item.title.replace(/\s+/g, "-") + ".docx"}>
                    <Button variant="outline" className="w-full justify-start">
                      <Download className="h-4 w-4" /> Download .docx
                    </Button>
                  </a>
                )}
                {!item.path?.startsWith("idb:") && (
                  <p className="text-xs text-slate-500">
                    Stored in the repo at <code className="text-aegis-200">{item.path}</code>.
                  </p>
                )}
              </CardContent>
            </Card>
            <Card className="lg:col-span-3">
              <CardHeader>
                <CardTitle>What's inside</CardTitle>
              </CardHeader>
              <CardContent>
                <BookOutline item={item} />
              </CardContent>
            </Card>
          </div>
        )}

        {item.type === "comic" && <ComicViewer item={item} />}
        {item.type === "video" && <VideoViewer item={item} />}

        {isDocLike && (
          <Card>
            <CardContent className="max-w-3xl">
              {storyText === null ? (
                <p className="py-10 text-center text-sm text-slate-500">Loading…</p>
              ) : (
                <MarkdownView>{storyText}</MarkdownView>
              )}
            </CardContent>
          </Card>
        )}

        {item.type === "doc" && item.path && !/\.(md|txt)$/i.test(item.path) && (
          <Card>
            <CardContent className="flex flex-col items-start gap-3">
              <p className="text-sm text-slate-400">This document is a binary file.</p>
              {downloadUrl && (
                <a href={downloadUrl} download>
                  <Button>
                    <Download className="h-4 w-4" /> Download
                  </Button>
                </a>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
