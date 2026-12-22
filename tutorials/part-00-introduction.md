# Part 0 — Introduction & Blueprint Orientation

**Status: Completed [Series Blueprint] | Active: [Part 0] | Next: [Part 1]**

> Series: **Build Aegis Assist — an AI operations assistant from an empty folder to a deployed, evaluated, guarded service.**
> Companion books: *AI Engineering: From Prompt to Production* (main) and *The AI Engineering Companion Workbook* (labs). This series is the code-first retelling: every part ends with a working, verified increment.

---

## 1. Product & Learning Outcomes

### What we are building

**Aegis Assist** is an internal AI operations assistant for **Merlion Pay** (a fictional Singapore payments company - all company data in this series is clearly-marked sample data). Its users are Security Operations Centre (SOC) analysts and merchant-ops engineers. It does four things, each worth a production lesson:

1. **Grounded answers** - answers questions from the internal policy/runbook corpus, always with citations, and says "I do not know" when the corpus does not contain the answer.
2. **Structured extraction** - turns alerts and tickets into validated JSON for dashboards.
3. **Bounded agent actions** - investigates an alert through a tool loop with a hard safety budget, one write tool behind human confirmation.
4. **Evidence everywhere** - every request emits logs, spans, token counts, and an evaluation-replayable trace.

### Learning outcomes

By completing all parts you will be able to:

- Stand up a typed TypeScript 5.x / Node.js 22 service with fail-fast configuration and structured logging.
- Implement the full RAG stack yourself: deterministic chunker, embedder protocol, pgvector storage, hybrid retrieval with reciprocal rank fusion, reranking, and the anti-hallucination airlock.
- Build structured-output extraction with schema validation and exactly one repair pass.
- Build an agent loop with a safety budget and least-privilege tools, and evaluate it by asserting on traces.
- Build a Python 3.12 + FastAPI evaluation harness ("Sentinel Eval") that gates deploys on four rulers (grounding, relevance, latency, cost).
- Build the guardrail funnel (validate → redact → scan → sanitize) that makes prompt injection expensive.
- Ship with Docker Compose and GitHub Actions, with the eval gate blocking quality regressions before merge.

### The series' engineering non-negotiables

- **No placeholders.** Every listing in every part is complete and runs as shown.
- **Fail fast, fail loudly.** Config validates at boot; missing secrets abort startup; guard verdicts and budget stops are visible, never silent.
- **Evidence over vibes.** If quality is not measured by the golden set, it is not claimed in this series.
- **Sample data is labelled.** Company names, numbers, and fixtures are sample data for practice.

---

## 2. Target Audience & Prerequisites

### Who this is for

- A working engineer (backend or full-stack) who has called an LLM API at least once and now wants the *system* around the model.
- A SOC / platform engineer who needs an assistant that can survive audit - least privilege, traces, and an evaluation story.
- A technical lead who wants to see, end to end, the architecture the companion books teach.

You do **not** need machine-learning background. You do need ordinary software craftsmanship: Git, HTTP APIs, SQL basics, and comfort in a terminal.

### Prerequisite checklist

| Requirement | Why | Quick check |
| --- | --- | --- |
| Node.js 22 LTS + npm 10 | Core service runtime | `node -v` → `v22.x` |
| TypeScript 5.x (via devDependency) | Types are the contract | `npx tsc --version` |
| Python 3.12 | Sentinel Eval harness | `python3 --version` → `3.12.x` |
| Docker + Compose v2 | Postgres + deployment | `docker compose version` |
| PostgreSQL 16 with pgvector | Vector storage (container provided) | provisioned in Part 1 |
| An OpenAI-compatible API key | Gateway calls | env var `LLM_API_KEY` set |
| Git + GitHub account | CI and Pages deployment (Part 8) | `git --version` |

> **Cost note:** the series is designed to run on a cheap, OpenAI-compatible endpoint. Parts 1-6 use the model a handful of times per verification. The eval harness (Part 7) replays 40 golden cases; at sample sizes this costs cents, not dollars. All fixtures also run against the deterministic `HashedEmbedder` and a `MockLLM` so CI never needs a key.

---

## 3. End-to-End System Architecture

### Mermaid diagram

```mermaid
flowchart LR
    subgraph Clients
        U[SOC analyst console]
        J[Nightly jobs / cron]
    end
    subgraph Core["aegis-core (TypeScript 5 / Node 22)"]
        G[Aegis Guard funnel]
        P[Prompt Registry]
        R[Retrieval: chunker, embedder, pgvector search + RRF + rerank]
        S[Grounded Answer Service + airlock]
        A[Agent Runtime + Tool Registry]
        GW[LLM Gateway + budgets]
    end
    subgraph Infra
        DB[(PostgreSQL 16 + pgvector)]
        M[Model API - OpenAI-compatible]
        D[Document store - data/docs]
    end
    subgraph Eval["sentinel-eval (Python 3.12 / FastAPI)"]
        GD[(golden.jsonl)]
        RN[Runner]
        GT[Gate]
    end
    U --> G --> P --> S
    S --> R --> DB
    S --> GW --> M
    A --> GW
    R --> D
    J --> GD --> RN --> GT --> S
```

### ASCII diagram (the 2 a.m. version)

```text
                ┌────────────────────────── aegis-core (TS/Node 22) ──────────────────────────┐
 user ────────► │ Aegis Guard ─► Prompt Registry ─► Grounded Answer ─────────┐                │
                │  (validate,       (versioned          │  ▲                 │                │
                │   redact,          contracts)         │  │ airlock:        │                │
                │   scan, sanitize)                     │  │ citations or    │                │
                │                                       ▼  │ "I do not know" │                │
                │              Retrieval ── embed/search/RRF/rerank ──┘    │                │
                │                  │                                       │                │
                │                  ▼                            Agent Loop ─┤ (budget,       │
                │            ┌──────────┐                     (sense/think/ │  least-priv)  │
                │            │ Postgres │                     act/check)   │                │
                │            │ +pgvector│                                   ▼                │
                │            └──────────┘                              LLM Gateway ──► Model API
                └────────────────────────────────────────────────────────────────────────────┘
 nightly ────► sentinel-eval (Py/FastAPI): golden.jsonl ─► runner ─► four rulers ─► GATE
```

### The one-paragraph architecture story

A request enters through **Aegis Guard**, which makes it clean and bounded before anything expensive happens. The **prompt registry** supplies versioned contracts - never inline strings. The **retrieval stack** (built in Parts 4-5) fetches and ranks evidence from pgvector; the **grounded answer service** composes a prompt from that evidence only, and its **airlock** rejects answers whose claims lack citations. The **LLM gateway** is the single door to models, logging tokens and enforcing budgets. When the task needs *action* rather than an answer, the **agent runtime** runs a bounded tool loop over least-privilege tools. Overnight and in CI, **Sentinel Eval** replays the golden set through the real production path and gates deploys on the four rulers. Every step emits structured logs and spans so the trace can be replayed and audited.

---

## 4. Series Roadmap & Milestones

| Part | File | Milestone (definition of done) |
| --- | --- | --- |
| 0 | `part-00-introduction.md` | Blueprint oriented; workspace tree agreed |
| 1 | `part-01-setup-and-architecture.md` | Monorepo boots; config fails fast; Compose up with pgvector; `/healthz` green |
| 2 | `part-02-prompt-and-chat-core.md` | Gateway client with timeout/retry/logging; prompt registry; streaming chat endpoint |
| 3 | `part-03-structured-outputs-and-tools.md` | Schema-validated extraction with one repair pass; tool registry with least privilege |
| 4 | `part-04-ingestion-and-vector-search.md` | Chunker + embedders + pgvector schema; ingest CLI; filtered top-k verified |
| 5 | `part-05-rag-pipeline.md` | Hybrid retrieval (RRF) + rerank + grounded answers with airlock and full traces |
| 6 | `part-06-agent-runtime.md` | Bounded agent loop; trace assertions; injection scenario blocked structurally |
| 7 | `part-07-evaluation-and-guardrails.md` | Sentinel Eval harness + golden set; guard funnel + guard regression in CI |
| 8 | `part-08-observability-deploy-and-ci.md` | Dockerfile + Compose prod-shape; CI pipeline with eval gate; launch runway |

Milestone rule: a part is "done" only when its **Verification** section passes on your machine, and its regression cases are committed.

---

## 5. Workspace Directory Tree & Setup

### Final tree (what we build toward)

```text
aegis-assist/
├── apps/
│   ├── core/                      # TypeScript 5 / Node.js 22 service
│   │   ├── src/
│   │   │   ├── config/            # typed, fail-fast config
│   │   │   ├── gateway/           # LLM gateway: client, ledger, log events
│   │   │   ├── prompts/           # versioned prompt registry
│   │   │   ├── retrieval/         # chunker, embedders, store, fusion, rerank
│   │   │   ├── answers/           # grounded answer service + airlock
│   │   │   ├── agent/             # bounded tool loop + tool registry
│   │   │   ├── guard/             # Aegis Guard funnel
│   │   │   ├── observe/           # spans + structured logging
│   │   │   └── server.ts          # Fastify HTTP surface
│   │   ├── migrations/            # SQL migrations (pgvector)
│   │   └── package.json
│   └── eval/                      # Sentinel Eval (Python 3.12 + FastAPI)
│       ├── golden/golden.jsonl
│       ├── runner.py
│       └── app.py                 # /metrics sidecar
├── packages/shared/               # shared types (if you split into workspaces)
├── data/docs/                     # corpus: sample policies + runbooks
├── docker/
│   ├── Dockerfile                 # multi-stage build
│   └── docker-compose.yml         # local + staging topology
├── .github/workflows/
│   ├── ci.yml                     # lint/typecheck/test + eval gate
│   └── deploy-pages.yml           # learning-portal deployment (companion website)
├── .env.example
└── README.md
```

### Setup now (5 commands, nothing skipped)

```bash
mkdir aegis-assist && cd aegis-assist && git init
mkdir -p apps/core/src apps/eval/golden data/docs docker .github/workflows
printf 'node_modules/\ndist/\n.env\ndata/cache/\n' > .gitignore
cp .env.example .env 2>/dev/null || true   # created in Part 1; harmless here
git add -A && git commit -m "chore: scaffold aegis-assist"
```

### Naming conventions (used consistently all series)

- Service: `aegis-core`; eval harness: `sentinel-eval`; guard: `Aegis Guard`; portal game: `Aegis Ops`.
- Prompt IDs: `grounded-answer@X.Y.Z`, `triage-extract@X.Y.Z` - semver, bumped on any text change.
- Chunk IDs: `<docId>::<NNN>` - stable across re-ingests.
- Trace IDs: UUID per user-visible request; span IDs per step.

---

*Next: Part 1 stands up the repository, the config loader, and the Docker topology - then verifies all three.*

**Status: Completed [Series Blueprint] | Active: [Part 0] | Next: [Part 1]**
