/** Fetch text content (docs/tutorials/stories) with caching. */
const cache = new Map<string, string>();

export async function fetchText(path: string): Promise<string> {
  const cached = cache.get(path);
  if (cached !== undefined) return cached;
  const res = await fetch(path);
  if (!res.ok) throw new Error(`fetch ${path}: ${res.status}`);
  const text = await res.text();
  cache.set(path, text);
  return text;
}

export interface TutorialPart {
  file: string;
  title: string;
  summary: string;
}

export const TUTORIAL_PARTS: TutorialPart[] = [
  { file: "part-00-introduction.md", title: "Part 0 — Introduction & Blueprint Orientation", summary: "Product, outcomes, architecture, roadmap, workspace tree." },
  { file: "part-01-setup-and-architecture.md", title: "Part 1 — Setup and Architecture", summary: "Typed service skeleton, fail-fast config, Compose + pgvector, honest healthcheck." },
  { file: "part-02-prompt-and-chat-core.md", title: "Part 2 — Prompt and Chat Core", summary: "LLM gateway (timeout/retry/ledger), prompt registry, streaming chat." },
  { file: "part-03-structured-outputs-and-tools.md", title: "Part 3 — Structured Outputs and Tools", summary: "Schema + validate + one repair pass; least-privilege tool registry." },
  { file: "part-04-ingestion-and-vector-search.md", title: "Part 4 — Ingestion and Vector Search", summary: "Chunker, embedders, pgvector store, same-embedder rule." },
  { file: "part-05-rag-pipeline.md", title: "Part 5 — The RAG Pipeline", summary: "Hybrid retrieval (RRF), grounded answers, the airlock." },
  { file: "part-06-agent-runtime.md", title: "Part 6 — The Agent Runtime", summary: "Bounded loop, safety budget, trace assertions." },
  { file: "part-07-evaluation-and-guardrails.md", title: "Part 7 — Evaluation and Guardrails", summary: "Golden set, Sentinel Eval gate, Aegis Guard funnel." },
  { file: "part-08-observability-deploy-and-ci.md", title: "Part 8 — Observability, Deployment, CI", summary: "Spans, Docker, GitHub Actions with the eval gate, launch runway." },
];

/** The workbook's interactive lab checklists (progress tracked in localStorage). */
export interface ChecklistDef {
  id: string;
  lab: string;
  title: string;
  items: string[];
}

export const WORKBOOK_CHECKLISTS: ChecklistDef[] = [
  {
    id: "lab-1", lab: "Lab 1", title: "First Model Call & the Token Ledger",
    items: [
      "Config fails fast with a readable error when a variable is missing",
      "First call logged: usage, finish_reason, latency in one JSON line",
      "TokenLedger snapshots to disk and reports ratio vs budget",
      "Monthly projection computed with printed arithmetic",
      ".env in .gitignore BEFORE first commit",
    ],
  },
  {
    id: "lab-2", lab: "Lab 2", title: "Prompt Engineering Drills",
    items: [
      "All three prompts follow the five-part anatomy in order",
      "Output contracts are last in every prompt",
      "Registry versions bumped semver; no inline prompts left",
      "Before/after scores recorded for all three",
      "Every added \u201Cdo not\u201D has a named regression case",
    ],
  },
  {
    id: "lab-3", lab: "Lab 3", title: "The Context Budget Worksheet",
    items: [
      "Allocation table filled; total within the 8k window",
      "History trim rule written and enforced in code",
      "Three break-exercises each have a recorded failure mode",
      "Reserve starvation impossible by construction",
      "Latency p95 after trim: measured number recorded",
    ],
  },
  {
    id: "lab-4", lab: "Lab 4", title: "Structured Outputs & Tool Schemas",
    items: [
      "Schema has enums + bounds; validator rejects instead of coercing",
      "Exactly one repair pass; second failure throws loudly",
      "All three failure patterns reproduced with recorded evidence",
      "finish_reason handled for truncation",
      "Tool redesign: validated args, allow-list, human confirmation",
    ],
  },
  {
    id: "lab-5", lab: "Lab 5", title: "The Chunking Clinic",
    items: [
      "All five defects diagnosed from diffs, not vibes",
      "Repairs applied; golden ingest test green",
      "Citation fragments recorded for D1",
      "hit@5 before/after recorded",
      "Determinism proven (CI run = local run)",
    ],
  },
  {
    id: "lab-6", lab: "Lab 6", title: "Vector Search from Scratch",
    items: [
      "Cosine computed by hand; normalization shown",
      "HashedEmbedder deterministic across runs",
      "Three query types executed with recorded results",
      "Same-embedder break reproduced, then refused by the index",
      "Filtered SQL runs with metadata predicates",
    ],
  },
  {
    id: "lab-7", lab: "Lab 7", title: "Assemble the RAG Pipeline",
    items: [
      "Full trace captured and annotated for one real question",
      "Hybrid + RRF enabled; trace delta recorded",
      "Three breaks reproduced with fixes + regression cases",
      "No-answer path verified for out-of-corpus question",
      "Version filter + tombstone proven in trace",
    ],
  },
  {
    id: "lab-8", lab: "Lab 8", title: "The Bounded Agent Loop",
    items: [
      "Four tools registered with correct readOnly metadata",
      "S1/S2 traces captured with assertions green",
      "Budget autopsy: all four removals documented + restored",
      "Escalation path explicit and user-visible",
      "Subtle-injection diagnosis names structural defences",
    ],
  },
  {
    id: "lab-9", lab: "Lab 9", title: "The Evaluation Gate",
    items: [
      "40-case golden set complete; no-answer and adversarial marked",
      "Healthy + degraded runs recorded with gate decisions",
      "Five failures triaged by class with fixes",
      "No-answer alarm defined from measured band",
      "Runner-integrity check implemented",
    ],
  },
  {
    id: "lab-10", lab: "Lab 10", title: "The Guardrail Gauntlet",
    items: [
      "All seven attack classes run on staging with recorded verdicts",
      "Redaction proven before the model call (trace evidence)",
      "Invisible unicode stripped; scanner then matches",
      "Paraphrase gap documented + pattern added",
      "Every catch pinned as a golden-set regression case",
    ],
  },
  {
    id: "lab-11", lab: "Lab 11", title: "Observability & Cost Triage",
    items: [
      "Latency breakdown computed from spans, dominant span named",
      "Token breakdown + two architecture changes with estimates",
      "Drift signal classified with paging threshold",
      "Three alarms designed from measured numbers",
      "Cache/eval integrity issue diagnosed + assertion added",
    ],
  },
  {
    id: "capstone", lab: "Capstone", title: "The Aegis Assist Launch Runway",
    items: [
      "Four worksheets completed with concrete numbers",
      "Memo: recommendation + evidence + risks + rollback",
      "Runway checklist signed row by row",
      "First-week guardrails: shadow %, cadence, kill-switch, holder",
      "Package assembled as a single artefact",
    ],
  },
];

/** Simple localStorage-backed progress store. */
const LS_PROGRESS = "aegis-workbook-progress-v1";

export type ProgressMap = Record<string, boolean>;

export function loadProgress(): ProgressMap {
  try {
    return JSON.parse(localStorage.getItem(LS_PROGRESS) ?? "{}") as ProgressMap;
  } catch {
    return {};
  }
}

export function saveProgress(map: ProgressMap): void {
  localStorage.setItem(LS_PROGRESS, JSON.stringify(map));
}

export function checklistScore(id: string, map: ProgressMap): { done: number; total: number } {
  const def = WORKBOOK_CHECKLISTS.find((c) => c.id === id);
  if (!def) return { done: 0, total: 0 };
  const done = def.items.filter((_, i) => map[`${id}:${i}`]).length;
  return { done, total: def.items.length };
}
