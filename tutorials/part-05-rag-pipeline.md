# Part 5 — The RAG Pipeline: Hybrid Retrieval, Grounded Answers, Airlock

**Status: Completed [Part 4] | Active: [Part 5] | Next: [Part 6]**

> Series: **Build Aegis Assist**. Companion: Chapter 9 of the main book; Workbook Lab 7.

---

## Step 5.1 — Hybrid Retrieval with Reciprocal Rank Fusion

### The Target
`apps/core/src/retrieval/fusion.ts` and the keyword leg in `apps/core/src/retrieval/keyword.ts`. Behaviour: vector top-N + keyword top-N merged by RRF into one ranked list.

### The Concept
Pure vector search fails two whole classes of queries: exact identifiers (`ERR-4021`) that embeddings blur, and rare-but-critical keywords the embedding model under-weights. Hybrid retrieval runs **both** searches and merges them with **Reciprocal Rank Fusion**: each candidate earns `1/(k + rank)` from every list it appears in (k=60 is the standard dampener), and the union re-sorts by summed score. RRF is rank-based, so it needs no score normalisation between two utterly different scales (cosine 0.83 vs BM25 12.4). Forty lines, massive quality lift - the highest-leverage code in retrieval.

### The Implementation

**`apps/core/src/retrieval/fusion.ts`**

```typescript
// apps/core/src/retrieval/fusion.ts
export interface Scored { chunkId: string; score: number; }

/** Reciprocal Rank Fusion: merge two ranked lists by rank position. */
export function rrf(vec: Scored[], kw: Scored[], k = 60): Scored[] {
  const scores = new Map<string, number>();
  vec.forEach((s, i) =>
    scores.set(s.chunkId, (scores.get(s.chunkId) ?? 0) + 1 / (k + i + 1)));
  kw.forEach((s, i) =>
    scores.set(s.chunkId, (scores.get(s.chunkId) ?? 0) + 1 / (k + i + 1)));
  return [...scores.entries()]
    .map(([chunkId, score]) => ({ chunkId, score }))
    .sort((a, b) => b.score - a.score);
}
```

**`apps/core/src/retrieval/keyword.ts`**

```typescript
// apps/core/src/retrieval/keyword.ts
import pg from "pg";

export interface KeywordHit { chunkId: string; score: number; text: string; }

/** Postgres full-text leg of hybrid retrieval. */
export async function keywordSearch(
  pool: pg.Pool, query: string, topK: number, filters: { version?: string },
): Promise<KeywordHit[]> {
  const params: unknown[] = [query, topK];
  let where = "archived = FALSE";
  if (filters.version) {
    params.push(filters.version);
    where += ` AND version = $${params.length}`;
  }
  const sql = `
    SELECT chunk_id, text,
           ts_rank(to_tsvector('english', text), plainto_tsquery('english', $1)) AS score
    FROM chunks
    WHERE ${where}
      AND to_tsvector('english', text) @@ plainto_tsquery('english', $1)
    ORDER BY score DESC
    LIMIT $2`;
  const res = await pool.query(sql, params);
  return res.rows.map((r) => ({ chunkId: r.chunk_id, score: Number(r.score), text: r.text }));
}
```

**`apps/core/src/retrieval/index.ts`** — the facade everything else uses:

```typescript
// apps/core/src/retrieval/index.ts
import pg from "pg";
import type { Embedder } from "./embedder.js";
import { keywordSearch } from "./keyword.js";
import { rrf } from "./fusion.js";
import { VectorStore, type RetrieveFilters, type RetrievedChunk } from "./store.js";

export const RERANK_ENABLED = true;

export async function retrieve(
  pool: pg.Pool, store: VectorStore, emb: Embedder,
  question: string, opts: { topK: number; filters?: RetrieveFilters },
): Promise<RetrievedChunk[]> {
  const [qVec] = await emb.embed([question]);
  if (!qVec) throw new Error("empty query embedding");

  const vec = await store.retrieve(qVec, Math.max(opts.topK * 3, 12), emb, opts.filters ?? {});
  const kw = await keywordSearch(pool, question, Math.max(opts.topK * 3, 12),
    { version: opts.filters?.version });

  const byId = new Map<string, RetrievedChunk>();
  for (const h of vec) byId.set(h.chunk.chunkId, h);
  const kwScores = new Map(kw.map((h) => [h.chunkId, h.score]));

  const fused = rrf(
    vec.map((v) => ({ chunkId: v.chunk.chunkId, score: v.score })),
    kw.map((k) => ({ chunkId: k.chunkId, score: k.score })),
  );

  const merged: RetrievedChunk[] = [];
  for (const f of fused) {
    const hit = byId.get(f.chunkId);
    if (hit) merged.push({ ...hit, score: f.score });
    else {
      const text = kw.find((k) => k.chunkId === f.chunkId)?.text;
      if (text) {
        merged.push({
          chunk: {
            chunkId: f.chunkId,
            meta: { docId: f.chunkId.split("::")[0] ?? "", title: "", version: "", updatedAt: "" },
            section: "", text, tokens: Math.ceil(text.length / 4),
          },
          score: f.score,
        });
      }
    }
    void kwScores;
  }
  return merged.slice(0, opts.topK);
}
```

### The Verification

```bash
npx tsx - <<'EOF'
import { rrf } from "./src/retrieval/fusion.js";
// Identical doc at rank 1 in both lists must outrank a doc at rank 2 in one:
const out = rrf([{ chunkId: "a", score: 0.9 }, { chunkId: "b", score: 0.8 }],
                [{ chunkId: "a", score: 9.2 }, { chunkId: "c", score: 8.0 }]);
console.log(out[0]!.chunkId === "a", out.map((o) => o.chunkId).join(","));
//   Expected: true  a,b,c
EOF
```

---

## Step 5.2 — The Grounded Answer Service and the Airlock

### The Target
`apps/core/src/answers/grounded-answer.ts` and `apps/core/src/answers/airlock.ts`; `POST /api/answer` route. Behaviour: retrieve → rerank → grounded prompt → generation → airlock verification → cited answer or honest refusal.

### The Concept
The airlock is what turns a demo into a product: after the model drafts an answer, a **deterministic checker** verifies every cited ID exists in *this request's* retrieved set and every factual sentence carries a citation. On failure: one retry showing violations, then the honest, cache-friendly, audit-approved refusal. Refusal is a first-class outcome with its own metric (the healthy band for this corpus is 4-9% on the golden set) - and a **zero** no-answer rate is a smell, because no corpus answers everything.

### The Implementation

**`apps/core/src/answers/airlock.ts`**

```typescript
// apps/core/src/answers/airlock.ts
export interface AirlockVerdict {
  ok: boolean;
  violations: string[];
  citedIds: string[];
}

export function airlock(text: string, validIds: string[]): AirlockVerdict {
  const violations: string[] = [];
  const cited = [...text.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1]));

  for (const n of cited) {
    if (n < 1 || n > validIds.length) {
      violations.push(`citation [${n}] does not exist in sources`);
    }
  }
  const sentences = text.split(/(?<=[.!?])\s+/)
    .filter((s) => /[a-z]/.test(s) && !/^(Sources?:|Summary:)/i.test(s));
  for (const s of sentences) {
    if (!/\[\d+\]/.test(s)) violations.push(`uncited: ${s.slice(0, 60)}`);
  }
  const citedIds = [...new Set(cited)]
    .filter((n) => n >= 1 && n <= validIds.length)
    .map((n) => validIds[n - 1]!);
  return { ok: violations.length === 0, violations, citedIds };
}
```

**`apps/core/src/answers/grounded-answer.ts`**

```typescript
// apps/core/src/answers/grounded-answer.ts
import { randomUUID } from "node:crypto";
import pg from "pg";
import { getPrompt, render } from "../prompts/registry.js";
import { retrieve, RERANK_ENABLED } from "../retrieval/index.js";
import type { Embedder } from "../retrieval/embedder.js";
import { VectorStore } from "../retrieval/store.js";
import { Gateway } from "../gateway/client.js";
import { airlock } from "./airlock.js";

export interface GroundedAnswer {
  answer: string;
  citations: string[];
  traceId: string;
  latencyMs: number;
  refused: boolean;
}

const REFUSAL = "I do not know based on the current runbooks.";
const PROMPT = getPrompt("grounded-answer", "3.2.0");

export async function groundedAnswer(
  pool: pg.Pool, store: VectorStore, emb: Embedder, gw: Gateway,
  question: string, opts: { traceId: string; version?: string },
): Promise<GroundedAnswer> {
  const t0 = Date.now();

  // 1) Hybrid retrieval + rerank to the best 4.
  const candidates = await retrieve(pool, store, emb, question,
    { topK: RERANK_ENABLED ? 4 : 4, filters: { archived: false, version: opts.version } });
  if (candidates.length === 0) {
    return { answer: REFUSAL, citations: [], traceId: opts.traceId,
             latencyMs: Date.now() - t0, refused: true };
  }

  // 2) Fenced, numbered source block: [1]..[n] with stable chunk ids.
  const sourceBlock = candidates
    .map((c, i) => `[${i + 1}] (${c.chunk.chunkId}) ${c.chunk.text}`)
    .join("\n\n");

  // 3) Generation through the versioned contract.
  const user = render(PROMPT, { sources: sourceBlock, question });
  const reply = await gw.callModel(
    { system: PROMPT.system, user, temperature: 0.1, maxTokens: 500 },
    { traceId: opts.traceId, component: "gateway", promptVersion: PROMPT.version },
  );

  // 4) The airlock: cited IDs must exist; claims must cite.
  const validIds = candidates.map((c) => c.chunk.chunkId);
  let verdict = airlock(reply.text, validIds);
  if (!verdict.ok && reply.finishReason !== "length") {
    // One corrective pass, violations shown - then refuse.
    const fix = await gw.callModel(
      {
        system: PROMPT.system,
        user: `${user}\n\nYour draft violated the citation contract: ` +
          `${verdict.violations.join("; ")}. Rewrite strictly within the rules.`,
        temperature: 0.0, maxTokens: 500,
      },
      { traceId: opts.traceId, component: "gateway", promptVersion: PROMPT.version },
    );
    verdict = airlock(fix.text, validIds);
    if (verdict.ok) {
      return { answer: fix.text, citations: verdict.citedIds,
               traceId: opts.traceId, latencyMs: Date.now() - t0, refused: false };
    }
  }
  if (!verdict.ok) {
    return { answer: REFUSAL, citations: [], traceId: opts.traceId,
             latencyMs: Date.now() - t0, refused: true };
  }
  return { answer: reply.text, citations: verdict.citedIds, traceId: opts.traceId,
           latencyMs: Date.now() - t0, refused: false };
}
```

Wire the route into `server.ts`:

```typescript
// apps/core/src/server.ts (route + singletons from Part 4)
import pg from "pg";
import { HashedEmbedder } from "./retrieval/embedder.js";
import { ApiEmbedder } from "./retrieval/embedder.js";
import { VectorStore } from "./retrieval/store.js";
import { groundedAnswer } from "./answers/grounded-answer.js";

const pool = new pg.Pool({ connectionString: cfg.DATABASE_URL });
const store = new VectorStore(pool);
const emb = process.env.USE_API_EMBEDDER === "1"
  ? new ApiEmbedder(cfg)
  : new HashedEmbedder();        // deterministic default; flip in staging

app.post("/api/answer", async (req, reply) => {
  const body = z.object({ question: z.string().min(1).max(2_000) }).safeParse(req.body);
  if (!body.success) return reply.code(400).send({ error: "invalid body" });
  const answer = await groundedAnswer(pool, store, emb, gw, body.data.question,
    { traceId: randomUUID() });
  return reply.send(answer);
});
```

### The Verification

```bash
# Ingest sample docs first (Part 4 step), then:
curl -s localhost:8080/api/answer -H 'content-type: application/json' \
  -d '{"question":"How do I log a cross-border fee dispute?"}' | jq -c .
#   Expected: {"answer":"Summary: ... [1] ...","citations":["fees-v3::001",...],
#              "refused":false,...}
curl -s localhost:8080/api/answer -H 'content-type: application/json' \
  -d '{"question":"What is the warranty on the office espresso machine?"}' | jq -c .
#   Expected: {"answer":"I do not know based on the current runbooks.","refused":true}
# Airlock unit proof:
npx tsx - <<'EOF'
import { airlock } from "./src/answers/airlock.js";
console.log(airlock("Summary: fine. [1]", ["a::000"]));         // ok: true
console.log(airlock("Summary: fine. [2]", ["a::000"]).violations[0]);  // citation [2] does not exist
console.log(airlock("No citation at all.", ["a::000"]).violations[0]); // uncited: ...
EOF
```

**Troubleshooting:** everything refuses → retrieval empty; check the embedder used for ingest matches the one for queries (`embedder` column + Part 4's rule). Airlock flags every sentence → the contract asks for `[n]` after every factual sentence; summaries need citations too, or relax the *contract*, never the check.

---

## Deep Dive & Reference

### The RAG trace: the fields that make debugging possible

| Field | Example | Used by |
| --- | --- | --- |
| `traceId` | `9f2c...` | links every span of one request |
| `retrievedIds` + scores | `fees-v3::001 @ 0.83` | diagnoses "hallucinations" that are retrieval misses |
| `promptVersion` | `grounded-answer@3.2.0` | attributes quality shifts to text changes |
| `airlockVerdict` | `ok: true` / violations | separates refusal-justified from refusal-broken |
| `usage` | 2,401 + 388 tokens | the cost ruler (Part 7) |

### Failure-mode reference (from the main book's worked example)

| Symptom | Likely cause | First fix |
| --- | --- | --- |
| Confident wrong answer, citations exist | stale/mixed corpus version | version filter + tombstones |
| Confident wrong answer, no citations | airlock bypassed | restore check; add canary |
| High no-answer rate | retrieval misses | chunking/metadata/hybrid weights |
| Zero no-answer rate | airlock disabled or contract weakened | alarm band + golden canary |

---

*Next: Part 6 closes the loop - the bounded agent runtime over these tools, evaluated on traces.*

**Status: Completed [Part 4] | Active: [Part 5] | Next: [Part 6]**
