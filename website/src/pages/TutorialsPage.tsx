import { ArrowRight, Clock, Wrench } from "lucide-react";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from "@/components/ui/core";
import type { Route } from "@/App";
import { TUTORIAL_PARTS } from "@/lib/content";

interface Props {
  navigate: (r: Route) => void;
}

const STACK = [
  "TypeScript 5.x on Node.js 22 LTS",
  "Fastify + zod",
  "PostgreSQL 16 + pgvector",
  "Python 3.12 · FastAPI (Sentinel Eval)",
  "Docker Compose",
  "GitHub Actions (eval gate in CI)",
];

export default function TutorialsPage({ navigate }: Props) {
  return (
    <div className="container-page py-10">
      <Badge variant="accent">Engineering Tutorial Series</Badge>
      <h1 className="mt-3 text-2xl font-bold text-white sm:text-3xl">
        Build Aegis Assist — 9 parts, empty folder to production
      </h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-400">
        Every part follows the same discipline: <b className="text-slate-200">The Target</b> (exact
        files and behaviour), <b className="text-slate-200">The Concept</b> (plain-English, before
        jargon), <b className="text-slate-200">The Implementation</b> (complete, unabbreviated code
        with why-comments), and <b className="text-slate-200">The Verification</b> (copy-pasteable
        commands with expected output). Deep dives and reference tables close each part.
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        {STACK.map((s) => (
          <span key={s} className="inline-flex items-center gap-1.5 rounded-full border border-aegis-800 bg-ink-900 px-3 py-1 text-xs text-slate-300">
            <Wrench className="h-3 w-3 text-aegis-glow" />
            {s}
          </span>
        ))}
      </div>

      <div className="mt-8 grid gap-4">
        {TUTORIAL_PARTS.map((part, i) => (
          <Card key={part.file} className="transition-colors hover:border-aegis-500">
            <CardHeader className="sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle>{part.title}</CardTitle>
                <p className="mt-1 text-sm text-slate-400">{part.summary}</p>
              </div>
              <div className="mt-3 flex items-center gap-2 sm:mt-0">
                <Badge variant={i === 0 ? "accent" : "default"}>
                  {i === 0 ? "start here" : `status banner included`}
                </Badge>
                <Button size="sm" variant="outline" onClick={() => navigate({ name: "tutorial", file: part.file })}>
                  Read <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </CardHeader>
            <CardContent className="pt-0">
              <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                <Clock className="h-3 w-3" /> ~{25 + i * 5}-{45 + i * 8} min · code-first
              </span>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
