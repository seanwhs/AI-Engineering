import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import {
  Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Select,
} from "@/components/ui/core";
import type { Route } from "@/App";
import { TYPE_META, type CatalogItem, type ItemType } from "@/lib/catalog";
import { cn, formatBytes, formatDate } from "@/lib/utils";

interface Props {
  navigate: (r: Route) => void;
  catalog: CatalogItem[];
  initialType?: ItemType;
}

export default function LibraryPage({ navigate, catalog, initialType }: Props) {
  const [type, setType] = useState<ItemType | "all">(initialType ?? "all");
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalog.filter((item) => {
      if (type !== "all" && item.type !== type) return false;
      if (!q) return true;
      const hay = `${item.title} ${item.author ?? ""} ${item.description ?? ""} ${item.tags.join(" ")}`.toLowerCase();
      return hay.includes(q);
    });
  }, [catalog, type, query]);

  const typeCounts = useMemo(() => {
    const map: Record<string, number> = { all: catalog.length };
    for (const t of Object.keys(TYPE_META) as ItemType[]) {
      map[t] = catalog.filter((i) => i.type === t).length;
    }
    return map;
  }, [catalog]);

  return (
    <div className="container-page py-10">
      <h1 className="text-2xl font-bold text-white sm:text-3xl">Library</h1>
      <p className="mt-2 max-w-2xl text-sm text-slate-400">
        The suite's books, workbook, docs, comics, videos and stories - plus everything you have
        uploaded. Search filters title, author, description and tags.
      </p>

      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <Input
            placeholder="Search the library..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-9"
            aria-label="Search library"
          />
        </div>
        <Select
          value={type}
          onChange={(e) => setType(e.target.value as ItemType | "all")}
          className="sm:w-56"
          aria-label="Filter by type"
        >
          <option value="all">All types ({typeCounts.all})</option>
          {(Object.keys(TYPE_META) as ItemType[]).map((t) => (
            <option key={t} value={t}>
              {TYPE_META[t].emoji} {TYPE_META[t].label} ({typeCounts[t]})
            </option>
          ))}
        </Select>
      </div>

      {filtered.length === 0 ? (
        <Card className="mt-8">
          <CardContent className="py-10 text-center text-sm text-slate-400">
            Nothing matches yet. Upload something from the <b>Upload</b> page - it appears here
            instantly and persists in your browser.
          </CardContent>
        </Card>
      ) : (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((item) => (
            <Card key={item.id} className="flex flex-col transition-colors hover:border-aegis-500">
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <Badge variant={item.source === "custom" ? "amber" : "default"}>
                    {TYPE_META[item.type].emoji} {TYPE_META[item.type].label}
                  </Badge>
                  {item.source === "custom" && <span className="text-[11px] text-amber-400">yours</span>}
                </div>
                <CardTitle className="mt-2 leading-snug">{item.title}</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col gap-3">
                {item.author && <p className="text-xs text-slate-400">by {item.author}</p>}
                {item.description && (
                  <p className="flex-1 text-sm leading-6 text-slate-400 line-clamp-3">
                    {item.description}
                  </p>
                )}
                <div className="flex flex-wrap gap-1.5">
                  {item.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full bg-ink-800 px-2 py-0.5 text-[11px] text-slate-400"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>{formatDate(item.addedAt)}</span>
                  {item.sizeBytes ? <span>{formatBytes(item.sizeBytes)}</span> : null}
                </div>
                <Button
                  size="sm"
                  className={cn("self-start")}
                  onClick={() => navigate({ name: "reader", item })}
                >
                  Open
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
