# Part 8 — Observability, Deployment, and CI

**Status: Completed [Part 7] | Active: [Part 8] | Next: [Series complete → build the learning portal]**

> Series: **Build Aegis Assist**. Companion: Chapter 13 of the main book; Workbook Labs 11 and Capstone.

---

## Step 8.1 — Spans Without a Vendor

### The Target
`apps/core/src/observe/trace.ts`. Behaviour: OpenTelemetry-shaped spans (traceId/spanId/parentSpanId/component/latency/attrs) emitted as one JSON line each - vendor-agnostic today, trivially exportable later.

### The Concept
Logs answer *what happened*; traces answer *why*. A trace is the ordered span tree of one request: guard (3 ms) → retrieval (embed 92 ms, search 14 ms, rerank 210 ms) → gateway (4.1 s, tokens) → airlock (11 ms). The Chapter 9 debugging drill runs on traces; Part 11 of the workbook is built from them. You do not need a tracing vendor on day one - you need field names that make migration mechanical, which is what this module fixes.

### The Implementation

**`apps/core/src/observe/trace.ts`**

```typescript
// apps/core/src/observe/trace.ts
import { randomUUID } from "node:crypto";

export type Component = "guard" | "retrieval" | "gateway" | "agent" | "airlock" | "answers";

export interface Span {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  component: Component;
  name: string;
  startedAt: string;
  latencyMs: number;
  attrs: Record<string, string | number | boolean>;
}

/** Returns an end() function; call it with attrs when the work finishes. */
export function startSpan(
  traceId: string,
  parent: Span | undefined,
  component: Component,
  name: string,
): (attrs: Span["attrs"]) => Span {
  const t0 = Date.now();
  const spanId = randomUUID();
  return (attrs) => ({
    traceId, spanId,
    ...(parent?.spanId ? { parentSpanId: parent.spanId } : {}),
    component, name,
    startedAt: new Date(t0).toISOString(),
    latencyMs: Date.now() - t0,
    attrs,
  });
}

export function emitSpan(span: Span): void {
  console.log(JSON.stringify({ event: "span", ...span }));
}
```

Wrap `groundedAnswer` internals (illustrative instrumentation; full file unchanged otherwise):

```typescript
// inside groundedAnswer(), after candidates are fetched:
import { startSpan, emitSpan } from "../observe/trace.js";

const endRetrieval = startSpan(opts.traceId, undefined, "retrieval", "hybrid");
// ...existing retrieval + rerank work...
emitSpan(endRetrieval({ topK: candidates.length, rerank: RERANK_ENABLED }));

const endGen = startSpan(opts.traceId, undefined, "gateway", "generate");
// ...existing gw.callModel(...)...
emitSpan(endGen({ promptTokens: reply.usage.promptTokens,
                  completionTokens: reply.usage.completionTokens }));
```

### The Verification

```bash
curl -s localhost:8080/api/answer -H 'content-type: application/json' \
  -d '{"question":"How do fee disputes get logged?"}' >/dev/null
# Tail the service log: two span lines with the same traceId:
#   {"event":"span","component":"retrieval",...}
#   {"event":"span","component":"gateway",...}
```

---

## Step 8.2 — The Container and the Production-Shape Compose

### The Target
`docker/Dockerfile` (multi-stage, non-root, healthcheck) and the compose topology from Part 1 promoted to the deploy shape.

### The Concept
The container exists so the 2 a.m. picture matches the design picture. Three rules make that true: **multi-stage builds** (the runtime image carries `node_modules` production subset + `dist/`, not the toolchain), **secrets at runtime** (the image contains zero credentials; they arrive via env or secret mount), and **honest health checks** (a process that cannot reach its database is not healthy - it is lonely).

### The Implementation

**`docker/Dockerfile`**

```dockerfile
# ---- build stage ----
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY apps/core/package*.json ./apps/core/
WORKDIR /app/apps/core
RUN npm ci
WORKDIR /app
COPY apps/core/ apps/core/
WORKDIR /app/apps/core
RUN npm run build          # tsc -> dist/

# ---- runtime stage ----
FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY apps/core/package*.json ./apps/core/
WORKDIR /app/apps/core
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/apps/core/dist ./dist
COPY --from=build /app/apps/core/migrations ../migrations
EXPOSE 8080
USER node
HEALTHCHECK --interval=30s --timeout=3s --retries=3 \
  CMD node -e "fetch('http://localhost:8080/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/server.js"]
```

**`docker/docker-compose.yml`** gains the eval sidecar (the full file from Part 1 plus):

```yaml
  eval:
    build:
      context: ../apps/eval
      dockerfile: Dockerfile.eval
    environment:
      AEGIS_CORE_URL: http://core:8080
      EVAL_REPORT: /data/eval-report.json
    ports: ["8001:8001"]
    depends_on: [core]
```

**`apps/eval/Dockerfile.eval`**

```dockerfile
FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
EXPOSE 8001
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8001"]
```

**`apps/eval/requirements.txt`**

```text
fastapi==0.115.6
uvicorn==0.34.0
```

### The Verification

```bash
docker compose -f docker/docker-compose.yml --profile full build
docker compose -f docker/docker-compose.yml --profile full up -d
docker compose -f docker/docker-compose.yml ps        # core + postgres + eval: healthy
curl -s localhost:8080/healthz | jq -c .              # {"status":"ok","db":"ok"}
curl -s localhost:8001/healthz | jq -c .              # {"status":"ok","service":"sentinel-eval"}
docker compose -f docker/docker-compose.yml --profile full down
```

**Troubleshooting:** `USER node` + read-only volume → mount `data/cache` as a named volume; the ledger needs write access. Build context too large → confirm `.dockerignore` excludes `node_modules`, `dist`, `data/cache`.

---

## Step 8.3 — CI: The Fire Door

### The Target
`.github/workflows/ci.yml` - lint, typecheck, unit tests, **eval gate**, guard regression, image build. Behaviour: quality drift blocks the merge with exit code 1 from the runner.

### The Concept
CI is where every previous part's discipline pays rent. The pipeline's distinctive job is the **eval gate**: the golden set replays through the staging service and the four rulers must clear their thresholds, or the merge is blocked - making quality drift a build failure instead of a support ticket. The guard regression replays the attack-pattern tests so the funnel cannot silently weaken. CI uses the deterministic `HashedEmbedder` and `MockLLM` paths where semantics are not under test; the nightly scheduled run (below) uses the real model and posts the report.

### The Implementation

**`.github/workflows/ci.yml`**

```yaml
name: ci
on:
  push: { branches: [main] }
  pull_request: {}

jobs:
  quality:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: pgvector/pgvector:pg16
        env:
          POSTGRES_PASSWORD: ci
          POSTGRES_DB: aegis_ci
        options: >-
          --health-cmd "pg_isready -U postgres"
          --health-interval 5s
          --health-timeout 5s
          --health-retries 10
        ports: ["5432:5432"]
    env:
      DATABASE_URL: postgres://postgres:ci@localhost:5432/aegis_ci
      PORT: "8080"
      # CI runs plumbing + guard + agent tests with deterministic embedders.
      # The eval gate runs against the service booted with MockLLM seeds.
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm, cache-dependency-path: apps/core/package-lock.json }
      - name: install core deps
        working-directory: apps/core
        run: npm ci
      - name: typecheck (strict)
        working-directory: apps/core
        run: npm run typecheck
      - name: unit + guard + agent tests
        working-directory: apps/core
        run: npm test
      - name: boot service against CI database
        working-directory: apps/core
        run: |
          export LLM_API_KEY=ci-stub LLM_BASE_URL=http://localhost:0 LLM_MODEL=mock
          npx tsx scripts/seed-and-serve.ts &
          echo $! > service.pid
          for i in $(seq 1 30); do curl -sf localhost:8080/healthz && break; sleep 1; done
      - name: eval gate (blocks the merge)
        run: python3 apps/eval/runner.py
      - name: container build
        run: docker build -f docker/Dockerfile .

  nightly-eval:
    if: github.event_name == 'schedule'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with: { python-version: "3.12" }
      - name: replay golden set against staging
        env:
          AEGIS_CORE_URL: ${{ secrets.AEGIS_STAGING_URL }}
        run: |
          python3 apps/eval/runner.py > report.json || true
          jq '{grounding, relevance, latency_p95_ms, pass: .pass}' report.json
      - uses: actions/upload-artifact@v4
        with: { name: nightly-eval-report, path: report.json }
```

> The learning-portal website that ships with this series deploys to GitHub Pages with `.github/workflows/deploy-pages.yml` (see the repository root `README.md` for the deployment walkthrough). That workflow is separate from CI on purpose: docs/portal deploys must never gate on model spend.

### The Verification

```bash
# Local CI rehearsal (the exact steps the runner will execute):
cd apps/core && npm run typecheck && npm test
# eval gate:
python3 apps/eval/runner.py; echo "exit: $?"   # 0 = pass; 1 = blocked (gate works)
# Push and watch:
git add -A && git commit -m "feat: aegis assist through part 8" && git push origin main
gh run watch   # or check the Actions tab
```

---

## Step 8.4 — The Launch Runway (Evidence-Based Checklist)

### The Target
No new code - the sign-off artefact. Behaviour: five evidence rows, each naming the log family, gate, or document an auditor can read.

### The Concept
Before the first production request, walk the runway. Every item is evidence-based: it references something that exists and can be shown. The workbook's Capstone turns this into signed worksheets; here it is as the series' closing checklist.

### The Implementation (the checklist, as committed documentation)

```markdown
<!-- docs/LAUNCH-RUNWAY.md (commit at the repo root under docs/) -->

## Aegis Assist v1 - Launch Runway (evidence-based)

1. **Quality evidence** - latest golden-set report attached (Part 7 runner output);
   grounding/relevance/latency above threshold on every category; no-answer rate
   inside the 4-9% band; failed-gate drill demonstrated (Workbook Lab 9).
2. **Security evidence** - guard regression green (Part 7 tests); secrets scan clean;
   least-privilege review of every tool signed (Part 3 checklist); write tools behind
   human confirmation (Part 6 trace assertions).
3. **Cost evidence** - token ledger projections reviewed (Part 2 ledger at sample
   traffic); routing rules measured per tier; budget fuse tested in staging.
4. **Operations evidence** - span structure importable to the dashboard (Part 8.1);
   alarms tuned: grounding drift < 0.88 two nights, quarantine spike > 25/hour,
   budget soft limit 80%; on-call runbook includes the trace-debugging drill.
5. **Rollback evidence** - previous image digest retained; prompt versions reversible
   via the registry (Part 2); corpus version pinning proven in staging (Part 5).
```

### The Verification

```bash
test -f docs/LAUNCH-RUNWAY.md && grep -c "evidence" docs/LAUNCH-RUNWAY.md
#   Expected: 5 evidence rows present
git log --oneline | head -8   # the series' increments, reviewable
```

---

## Deep Dive & Reference

### Latency + cost reference (from the main book's worked example)

| Lever | Effect | Watch out for |
| --- | --- | --- |
| Stream the first line | perceived latency −80% | never stream un-verified cited content |
| Tighten output contract | generation time −40% | grounding re-gate required after change |
| Trim history + drop stale sources | prompt tokens −60% | summary loss on long threads - keep rolling summary |
| Prefix caching | repeat-prompt cost −90% | cache namespace must differ for eval vs prod |
| Model routing | cost −50-70% | per-tier golden-set scores decide the route |

### CI gate reference

| Job | Blocks merge? | Needs a key? |
| --- | --- | --- |
| typecheck + unit + guard tests | yes | no (deterministic paths) |
| eval gate (PR) | yes | no (MockLLM seeds) |
| nightly eval (schedule) | no - reports + artifacts | yes (real staging) |
| portal Pages deploy | no - separate workflow | no |

---

**Series complete.** You have built the system the books teach: grounded answers with an airlock, structured extraction, a bounded agent, an eval gate, a guard funnel, and a deploy pipeline that measures before it ships. Continue with the **Companion Workbook** capstone and the **learning portal** (website) that hosts this suite.

**Status: Completed [Part 7] | Active: [Part 8] | Next: [Series complete → build the learning portal]**
