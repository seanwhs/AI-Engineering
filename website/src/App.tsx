import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookOpen, Boxes, FilePlus2, GraduationCap, Home, Info, Library,
  Menu, NotebookPen, X,
} from "lucide-react";
import { Button } from "@/components/ui/core";
import { cn, withBase } from "@/lib/utils";
import {
  CatalogItem, ItemType, loadSeedManifest, loadCustomItems, mergeCatalog, TYPE_META,
} from "@/lib/catalog";
import { TUTORIAL_PARTS } from "@/lib/content";
import HomePage from "@/pages/HomePage";
import LibraryPage from "@/pages/LibraryPage";
import ReaderPage from "@/pages/ReaderPage";
import TutorialsPage from "@/pages/TutorialsPage";
import TutorialPage from "@/pages/TutorialPage";
import WorkbookPage from "@/pages/WorkbookPage";
import GamePage from "@/pages/GamePage";
import UploaderPage from "@/pages/UploaderPage";
import AboutPage from "@/pages/AboutPage";

export type Route =
  | { name: "home" }
  | { name: "library"; type?: ItemType }
  | { name: "reader"; item: CatalogItem }
  | { name: "tutorials" }
  | { name: "tutorial"; file: string }
  | { name: "workbook" }
  | { name: "game" }
  | { name: "upload" }
  | { name: "about" };

const NAV: { label: string; icon: React.ComponentType<{ className?: string }>; route: Route }[] = [
  { label: "Home", icon: Home, route: { name: "home" } },
  { label: "Library", icon: Library, route: { name: "library" } },
  { label: "Tutorials", icon: GraduationCap, route: { name: "tutorials" } },
  { label: "Workbook", icon: NotebookPen, route: { name: "workbook" } },
  { label: "Aegis Ops 3D", icon: Boxes, route: { name: "game" } },
  { label: "Upload", icon: FilePlus2, route: { name: "upload" } },
  { label: "About", icon: Info, route: { name: "about" } },
];

export default function App() {
  const [route, setRoute] = useState<Route>({ name: "home" });
  const [menuOpen, setMenuOpen] = useState(false);
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [catalogVersion, setCatalogVersion] = useState(0);

  // Load seed manifest + custom items; rerun when the catalog changes.
  useEffect(() => {
    let alive = true;
    loadSeedManifest().then((seed) => {
      if (!alive) return;
      setCatalog(mergeCatalog(seed, loadCustomItems()));
    });
    return () => {
      alive = false;
    };
  }, [catalogVersion]);

  const navigate = useCallback((r: Route) => {
    setRoute(r);
    setMenuOpen(false);
    window.scrollTo({ top: 0 });
  }, []);

  const refreshCatalog = useCallback(() => setCatalogVersion((v) => v + 1), []);

  const counts = useMemo(() => {
    const map: Record<ItemType, number> = { book: 0, doc: 0, comic: 0, video: 0, story: 0 };
    for (const item of catalog) map[item.type] += 1;
    return map;
  }, [catalog]);

  return (
    <div className="min-h-screen flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-aegis-800/70 bg-ink-950/90 backdrop-blur">
        <div className="container-page flex h-16 items-center justify-between gap-3">
          <button
            className="flex items-center gap-3 text-left"
            onClick={() => navigate({ name: "home" })}
            aria-label="Go to home"
          >
            <img src={withBase("favicon.svg")} alt="" className="h-9 w-9" />
            <span className="leading-tight">
              <span className="block text-sm font-bold text-white sm:text-base">
                AI Engineering: From Prompt to Production
              </span>
              <span className="block text-[11px] text-aegis-300 sm:text-xs">
                Learning Portal · Draft Edition · Aegis Assist Suite
              </span>
            </span>
          </button>
          <nav className="hidden items-center gap-1 lg:flex">
            {NAV.map(({ label, icon: Icon, route: r }) => (
              <button
                key={label}
                onClick={() => navigate(r)}
                className={cn(
                  "flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm transition-colors",
                  route.name === r.name
                    ? "bg-aegis-500/20 text-aegis-glow"
                    : "text-slate-300 hover:bg-ink-800 hover:text-white",
                )}
              >
                <Icon className="h-4 w-4" />
                {label}
              </button>
            ))}
          </nav>
          <Button
            variant="outline"
            size="icon"
            className="lg:hidden"
            aria-label="Toggle menu"
            onClick={() => setMenuOpen((v) => !v)}
          >
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </Button>
        </div>
        {menuOpen && (
          <nav className="container-page grid gap-1 pb-4 lg:hidden">
            {NAV.map(({ label, icon: Icon, route: r }) => (
              <button
                key={label}
                onClick={() => navigate(r)}
                className={cn(
                  "flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm",
                  route.name === r.name ? "bg-aegis-500/20 text-aegis-glow" : "text-slate-300 hover:bg-ink-800",
                )}
              >
                <Icon className="h-4 w-4" />
                {label}
              </button>
            ))}
          </nav>
        )}
      </header>

      {/* Main */}
      <main className="flex-1">
        {route.name === "home" && <HomePage navigate={navigate} counts={counts} />}
        {route.name === "library" && (
          <LibraryPage navigate={navigate} catalog={catalog} initialType={route.type} />
        )}
        {route.name === "reader" && <ReaderPage navigate={navigate} item={route.item} />}
        {route.name === "tutorials" && <TutorialsPage navigate={navigate} />}
        {route.name === "tutorial" && <TutorialPage navigate={navigate} file={route.file} />}
        {route.name === "workbook" && <WorkbookPage />}
        {route.name === "game" && <GamePage />}
        {route.name === "upload" && <UploaderPage navigate={navigate} onChanged={refreshCatalog} />}
        {route.name === "about" && <AboutPage navigate={navigate} />}
      </main>

      {/* Footer */}
      <footer className="border-t border-aegis-800/70 bg-ink-950">
        <div className="container-page flex flex-col gap-2 py-6 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <span>
            AI Engineering: From Prompt to Production · Draft Edition · Sean Wong · Singapore
          </span>
          <span>
            {TUTORIAL_PARTS.length} tutorial parts · {catalog.length} library items · built for GitHub Pages
          </span>
        </div>
      </footer>
    </div>
  );
}

export function TypeBadgeRow({ types }: { types: Record<ItemType, number> }) {
  return (
    <div className="flex flex-wrap gap-2">
      {(Object.keys(TYPE_META) as ItemType[]).map((t) => (
        <span
          key={t}
          className="inline-flex items-center gap-1.5 rounded-full border border-aegis-800 bg-ink-900 px-3 py-1 text-xs text-slate-300"
        >
          <span>{TYPE_META[t].emoji}</span>
          {TYPE_META[t].label}
          <span className="font-semibold text-aegis-glow">{types[t]}</span>
        </span>
      ))}
    </div>
  );
}

export function BookHeroCard() {
  return (
    <div className="panel flex flex-col items-start gap-4 p-6 sm:flex-row sm:items-center">
      <BookOpen className="h-10 w-10 shrink-0 text-aegis-glow" />
      <div>
        <h3 className="text-lg font-bold text-white">The two-book suite</h3>
        <p className="mt-1 text-sm text-slate-400">
          <span className="text-slate-200">Main book:</span> AI Engineering: From Prompt to
          Production · <span className="text-slate-200">Workbook:</span> twelve guided labs with
          complete answer keys. Both are in the Library, ready to download.
        </p>
      </div>
    </div>
  );
}
