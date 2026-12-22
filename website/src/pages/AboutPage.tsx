import { BookOpen, Boxes, GraduationCap, MapPin, ShieldCheck, Sparkles } from "lucide-react";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Separator } from "@/components/ui/core";
import type { Route } from "@/App";
import { withBase } from "@/lib/utils";

interface Props {
  navigate: (r: Route) => void;
}

export default function AboutPage({ navigate }: Props) {
  return (
    <div className="container-page py-10">
      <Badge variant="accent">About the suite & the author</Badge>
      <h1 className="mt-3 text-2xl font-bold text-white sm:text-3xl">
        Built to take AI systems from prompt to production
      </h1>

      <Card className="mt-6">
        <CardContent className="flex flex-col gap-5 sm:flex-row">
          <img
            src={withBase("content/comics/pip-workbook.png")}
            alt="Pip, the suite's robot mascot, holding a workbook"
            className="h-40 w-40 shrink-0 self-start rounded-2xl border border-aegis-800 object-cover sm:h-48 sm:w-48"
          />
          <div>
            <h2 className="text-xl font-bold text-white">Sean Wong</h2>
            <p className="text-sm text-aegis-300">
              Enterprise Architect · AI-Native Full-Stack Developer · ACTA-certified Technical
              Trainer, Singapore
            </p>
            <p className="mt-3 text-sm leading-6 text-slate-300">
              Sean works at the intersection of <b>agentic AI engineering</b> and{" "}
              <b>cybersecurity operations</b>, designing secure, AI-augmented systems for
              high-stakes environments - modern web ecosystems, workflow automation, and SOC
              tooling. He bridges business risk and engineering reality: threat models for agentic
              systems, least-privilege tool architectures for LLM agents, prompt-injection defences
              for adversarial security data, and evaluation harnesses that catch model drift before
              it reaches a Security Operations Centre.
            </p>
            <p className="mt-3 text-sm leading-6 text-slate-300">
              Through training in Singapore and across regulated industries, he helps engineers and
              technical leaders move from experimental AI pilots to resilient production systems
              that measurably improve quality, speed up investigation, and survive audit.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-aegis-800 bg-ink-900 px-3 py-1 text-xs text-slate-300">
                <MapPin className="h-3.5 w-3.5 text-aegis-glow" /> Singapore · SEA engagements
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-aegis-800 bg-ink-900 px-3 py-1 text-xs text-slate-300">
                <ShieldCheck className="h-3.5 w-3.5 text-aegis-glow" /> SOC + agentic security
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-aegis-800 bg-ink-900 px-3 py-1 text-xs text-slate-300">
                <Sparkles className="h-3.5 w-3.5 text-aegis-glow" /> ACTA-certified trainer
              </span>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="mt-6 grid gap-5 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BookOpen className="h-5 w-5 text-aegis-glow" /> The books
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-slate-400">
            Two publication-grade drafts: the 13-chapter main book and the 12-lab companion
            workbook with complete answer keys - same case study, same naming, same code.
            <Button size="sm" variant="outline" className="mt-3" onClick={() => navigate({ name: "library", type: "book" })}>
              Open the library
            </Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <GraduationCap className="h-5 w-5 text-aegis-glow" /> The tutorials
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-slate-400">
            Nine code-first parts in the Target → Concept → Implementation → Verification format,
            building the aegis-assist repo end to end - with Deep Dive &amp; Reference sections.
            <Button size="sm" variant="outline" className="mt-3" onClick={() => navigate({ name: "tutorials" })}>
              Start building
            </Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Boxes className="h-5 w-5 text-aegis-glow" /> The simulation
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-slate-400">
            Aegis Ops: Production Runway - a 3D game where you route prompt packages through the
            real pipeline stations and learn failure modes by causing them (safely).
            <Button size="sm" variant="outline" className="mt-3" onClick={() => navigate({ name: "game" })}>
              Play now
            </Button>
          </CardContent>
        </Card>
      </div>

      <Separator className="my-8" />

      <div className="text-xs leading-6 text-slate-500">
        <p>
          <b className="text-slate-400">Sample-data notice:</b> Merlion Pay, Aegis Assist, its
          metrics, incidents, and fixtures are illustrative sample data for teaching. The
          engineering patterns, failure modes, and defences are real and battle-tested.
        </p>
        <p className="mt-2">
          <b className="text-slate-400">Draft Edition:</b> this suite is a working draft - contents
          are complete and publication-grade; labels flag the edition only.
        </p>
      </div>
    </div>
  );
}
