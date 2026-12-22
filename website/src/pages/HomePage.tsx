import {
  BookOpen, Boxes, FilePlus2, GraduationCap, NotebookPen, ShieldCheck,
} from "lucide-react";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from "@/components/ui/core";
import { TypeBadgeRow } from "@/App";
import type { Route } from "@/App";
import type { ItemType } from "@/lib/catalog";
import { TUTORIAL_PARTS, WORKBOOK_CHECKLISTS } from "@/lib/content";

interface Props {
  navigate: (r: Route) => void;
  counts: Record<ItemType, number>;
}

const FEATURES = [
  {
    icon: BookOpen,
    title: "Books & Workbook",
    body: "The main book (13 chapters, 3 appendices) and the companion workbook (12 labs + answer keys), formatted for reading and download.",
    route: { name: "library", type: "book" } as Route,
    cta: "Open the Library",
  },
  {
    icon: GraduationCap,
    title: "9-Part Tutorial Series",
    body: "Build Aegis Assist from an empty folder to a deployed, evaluated, guarded service - TypeScript 5, Node 22, pgvector, Python eval harness, Docker, CI.",
    route: { name: "tutorials" } as Route,
    cta: "Start Part 0",
  },
  {
    icon: Boxes,
    title: "Aegis Ops: 3D Simulation",
    body: "Run the production pipeline in React Three Fiber: route prompts through guard, retrieval, airlock and eval stations - and watch failure modes happen in real time.",
    route: { name: "game" } as Route,
    cta: "Play the runway",
  },
  {
    icon: NotebookPen,
    title: "Interactive Workbook Checklists",
    body: "Track progress through every lab checklist right here - scores persist in your browser and sync with the workbook PDF.",
    route: { name: "workbook" } as Route,
    cta: "Track your labs",
  },
  {
    icon: FilePlus2,
    title: "Your Own Content Library",
    body: "Upload books, docs, comics, videos and stories - stored client-side (IndexedDB) with JSON manifest export/import so you can commit and redeploy.",
    route: { name: "upload" } as Route,
    cta: "Upload content",
  },
  {
    icon: ShieldCheck,
    title: "Security-First Pedagogy",
    body: "Prompt-injection defence drills, least-privilege tool design, and an evaluation gate that treats quality drift like an outage.",
    route: { name: "about" } as Route,
    cta: "Meet the author",
  },
];

export default function HomePage({ navigate, counts }: Props) {
  return (
    <div>
      {/* Hero */}
      <section className="relative overflow-hidden border-b border-aegis-800/60">
        <div
          className="pointer-events-none absolute inset-0 opacity-40"
          style={{
            background:
              "radial-gradient(60% 60% at 70% 20%, rgba(55,220,242,0.18) 0%, rgba(10,22,40,0) 60%), radial-gradient(40% 40% at 20% 80%, rgba(27,107,122,0.35) 0%, rgba(10,22,40,0) 70%)",
          }}
        />
        <div className="container-page relative py-16 sm:py-24">
          <Badge variant="accent" className="mb-4">Draft Edition · Two-book suite + tutorials + portal</Badge>
          <h1 className="max-w-3xl text-3xl font-extrabold leading-tight text-white sm:text-5xl">
            AI Engineering:{" "}
            <span className="bg-gradient-to-r from-aegis-glow to-aegis-300 bg-clip-text text-transparent">
              From Prompt to Production
            </span>
          </h1>
          <p className="mt-4 max-w-2xl text-base text-slate-300 sm:text-lg">
            A dummies-friendly field guide to building reliable LLM systems that survive real
            users - grounded answers, bounded agents, evaluation gates, and guardrails - taught
            through one running case study: <span className="text-white">Aegis Assist at Merlion Pay</span>.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button variant="glow" size="lg" onClick={() => navigate({ name: "library", type: "book" })}>
              <BookOpen className="h-5 w-5" /> Get the books
            </Button>
            <Button variant="outline" size="lg" onClick={() => navigate({ name: "tutorials" })}>
              <GraduationCap className="h-5 w-5" /> Build along in 9 parts
            </Button>
            <Button variant="outline" size="lg" onClick={() => navigate({ name: "game" })}>
              <Boxes className="h-5 w-5" /> Play Aegis Ops 3D
            </Button>
          </div>
          <div className="mt-10">
            <TypeBadgeRow types={counts} />
          </div>
        </div>
      </section>

      {/* Feature grid */}
      <section className="container-page py-12 sm:py-16">
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, body, route, cta }) => (
            <Card key={title} className="flex flex-col">
              <CardHeader>
                <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-aegis-500/15 text-aegis-glow">
                  <Icon className="h-5 w-5" />
                </div>
                <CardTitle>{title}</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col gap-4">
                <p className="flex-1 text-sm leading-6 text-slate-400">{body}</p>
                <Button variant="outline" size="sm" className="self-start" onClick={() => navigate(route)}>
                  {cta}
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      {/* Series map */}
      <section className="border-t border-aegis-800/60 bg-ink-900/40">
        <div className="container-page py-12 sm:py-16">
          <h2 className="text-2xl font-bold text-white">The learning path, end to end</h2>
          <p className="mt-2 max-w-2xl text-sm text-slate-400">
            Read a chapter, run the matching tutorial part, then do the workbook lab. The same
            naming, schemas, and project - Aegis Assist - are used everywhere.
          </p>
          <div className="mt-6 grid gap-3 md:grid-cols-3">
            {[
              {
                step: "1 · Read",
                title: "Main book chapters",
                body: "13 chapters + 3 appendices: foundations, building, hardening, shipping - with Pip cartoons and full code.",
              },
              {
                step: "2 · Build",
                title: `${TUTORIAL_PARTS.length} tutorial parts`,
                body: "Each step in the Target → Concept → Implementation → Verification format, with Deep Dive & Reference sections.",
              },
              {
                step: "3 · Practise",
                title: `${WORKBOOK_CHECKLISTS.length} workbook labs`,
                body: "Guided steps, debugging clinics, self-assessment rubrics, and complete worked answer keys.",
              },
            ].map((s) => (
              <Card key={s.step}>
                <CardHeader>
                  <Badge variant="accent">{s.step}</Badge>
                  <CardTitle className="mt-2">{s.title}</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm text-slate-400">{s.body}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
