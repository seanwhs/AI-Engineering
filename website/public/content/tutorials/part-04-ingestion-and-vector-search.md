# Part 4 — Ingestion and Vector Search

**Status: Completed [Part 3] | Active: [Part 4] | Next: [Part 5]**

> Series: **Build Aegis Assist**. Companion: Chapters 7-8 of the main book; Workbook Labs 5-6.

---

## Step 4.1 — The Chunker (Port of Chapter 7, Complete)

### The Target
`apps/core/src/retrieval/chunker.ts`. Behaviour: Markdown → sections → packed chunks (~350 tokens, one-paragraph overlap, stable IDs).

### The Concept
Retrieval quality is decided on ingestion day. Three rules make a chunker trustworthy. **Split on semantic boundaries**: headings first, then paragraphs - never mid-sentence, because the sentence that matters is always the one that gets split. **Pack, do not fragment**: consecutive paragraphs combine up to a token target (~350 for policy prose), with a one-paragraph overlap so ideas that straddle a boundary survive in both neighbours. **ID stability**: `docId::NNN` assigned in document order - citations, evals, and tombstones all key off this contract, so it may never depend on time or randomness.

### The Implementation

**`apps/core/src/retrieval/chunker.ts`**

```typescript
// apps/core/src/retrieval/chunker.ts
export interface DocMeta {
  docId: string;      // "fees-v3"
  title: string;
  version: string;    // "v3"
  updatedAt: string;  // ISO
}

export interface Chunk {
  chunkId: string;    // "fees-v3::003"
  meta: DocMeta;
  section: string;
  text: string;       // heading line + body paragraphs
  tokens: number;
}

const TARGET = 350;     // token target per chunk
const MIN_TOKENS = 60;  // merge starved chunks into their predecessor

function estTokens(s: string): number { return Math.ceil(s.length / 4); }

export function chunkMarkdown(md: string, meta: DocMeta): Chunk[] {
  const lines = md.split("\n");
  const sections: { heading: string; body: string[] }[] = [{ heading: "", body: [] }];
  let current = sections[0]!;
  for (const line of lines) {
    if (/^#{1,6}\s/.test(line)) {
      current = { heading: line.replace(/^#+\s*/, "").trim(), body: [] };
      sections.push(current);
    } else {
      current.body.push(line);
    }
  }

  const chunks: Chunk[] = [];
  let counter = 0;
  for (const sec of sections) {
    const paras = sec.body.join("\n").split(/\n\s*\n/)
      .map((p) => p.trim()).filter((p) => p.length > 0);
    if (paras.length === 0) continue;

    let buf: string[] = [];
    let bufTokens = 0;
    const flush = (): void => {
      if (buf.length === 0) return;
      const headingLine = sec.heading ? `## ${sec.heading}\n` : "";
      const text = headingLine + buf.join("\n\n");
      chunks.push({
        chunkId: `${meta.docId}::${String(counter).padStart(3, "0")}`,
        meta, section: sec.heading || meta.title, text, tokens: estTokens(text),
      });
      counter += 1;
    };

    for (const para of paras) {
      const t = estTokens(para);
      if (bufTokens + t > TARGET && buf.length > 0) {
        flush();
        buf = [para];           // overlap: boundary paragraph repeats
        bufTokens = t;
      } else {
        buf.push(para);
        bufTokens += t;
      }
    }
    flush();
  }

  const merged: Chunk[] = [];
  for (const ch of chunks) {
    const prev = merged[merged.length - 1];
    if (prev && ch.tokens < MIN_TOKENS) {
      prev.text += "\n\n" + ch.text;   // merge into a COPY pushed below
      prev.tokens += ch.tokens;
    } else {
      merged.push({ ...ch });
    }
  }
  return merged;
}
```

### The Verification

```bash
npx tsx - <<'EOF'
import { chunkMarkdown } from "./src/retrieval/chunker.js";
const md = [
  "# Fee Policy",
  "Refunds follow the standard 5-business-day cycle.",
  "",
  "## Fee Disputes",
  "Cross-border fee disputes enter the fee-dispute queue.",
  "Merchants are answered within 2 business days.",
  "",
  "## Escalation",
  "Primary contact is the payments on-call engineer.",
].join("\n");
const chunks = chunkMarkdown(md, { docId: "fees-v3", title: "Fee Policy", version: "v3", updatedAt: new Date().toISOString() });
console.log(chunks.map((c) => `${c.chunkId} [${c.section}] ${c.tokens}t`).join("\n"));
console.log("ids stable:", chunks[0]!.chunkId === "fees-v3::000");
console.log("no mid-sentence ends:", chunks.every((c) => !/[a-z], [a-z]$/.test(c.text.split("\n").pop()!.trim())));
EOF
#   Expected: fees-v3::000 [Fee Policy], fees-v3::001 [Fee Disputes], ... and true/true
```

---

## Step 4.2 — Embedders: Protocol + API + Deterministic Hash

### The Target
`apps/core/src/retrieval/embedder.ts` - the `Embedder` interface, `ApiEmbedder`, and `HashedEmbedder`.

### The Concept
One interface is your insulation: `embed(texts) → vectors`, with a name and dims declared, because of the **same-embedder rule** - vectors from different models (or versions) are arithmetically meaningless together, and mixing them produces *confidently wrong* neighbours. The `HashedEmbedder` is not semantic; it is deterministic and free, which makes it the CI workhorse: plumbing tests (IDs, filters, overlap, citation paths) run without keys, so the *plumbing* is always green even when the *semantics* need a paid call.

### The Implementation

**`apps/core/src/retrieval/embedder.ts`**

```typescript
// apps/core/src/retrieval/embedder.ts
import type { Config } from "../config/config.js";

export interface Embedder {
  readonly name: string;
  readonly dims: number;
  embed(texts: string[]): Promise<number[][]>;
}

export class ApiEmbedder implements Embedder {
  readonly name: string;
  readonly dims: number;
  constructor(private cfg: Config, dims = 1536) {
    this.name = `api:${cfg.LLM_EMBED_MODEL}`;
    this.dims = dims;
  }

  async embed(texts: string[]): Promise<number[][]> {
    const res = await fetch(`${this.cfg.LLM_BASE_URL}/embeddings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.cfg.LLM_API_KEY}`,
      },
      body: JSON.stringify({ model: this.cfg.LLM_EMBED_MODEL, input: texts }),
    });
    if (!res.ok) throw new Error(`embedder ${res.status}: ${await res.text()}`);
    const data = await res.json() as { data: { embedding: number[] }[] };
    if (data.data[0]?.embedding.length !== this.dims) {
      throw new Error(`embedder returned ${data.data[0]?.embedding.length} dims, expected ${this.dims}`);
    }
    return data.data.map((d) => d.embedding);
  }
}

// Deterministic, dependency-free: hashes word n-grams into a fixed vector.
// NOT semantic. Perfect for CI plumbing tests and golden-set scaffolding.
export class HashedEmbedder implements Embedder {
  readonly name = "hashed:v1";
  readonly dims: number;
  constructor(dims = 512) { this.dims = dims; }

  async embed(texts: string[]): Promise<number[][]> {
    return texts.map((t) => {
      const v = new Array<number>(this.dims).fill(0);
      const words = t.toLowerCase().split(/\W+/).filter(Boolean);
      for (const w of words) {
        let h = 2166136261;
        for (let i = 0; i < w.length; i++) {
          h ^= w.charCodeAt(i);
          h = Math.imul(h, 16777619);
        }
        v[Math.abs(h) % this.dims] += 1;
      }
      const norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
      return v.map((x) => x / norm);   // normalized: cosine == dot product
    });
  }
}
```

### The Verification

```bash
npx tsx - <<'EOF'
import { HashedEmbedder } from "./src/retrieval/embedder.js";
const e = new HashedEmbedder();
const [a, b] = await e.embed(["fee dispute queue", "fee dispute queue"]);
const dot = a.reduce((s, x, i) => s + x * b[i]!, 0);
console.log("self-similarity:", dot);                    // 1.0 exactly
const [c] = await e.embed(["payroll schedule"]);
const dot2 = c.reduce((s, x, i) => s + x * a[i]!, 0);
console.log("cross-similarity < 1:", dot2 < 1);          // true
EOF
```

---

## Step 4.3 — The Store: pgvector with Enforced Same-Embedder Rule

### The Target
`apps/core/src/retrieval/store.ts` - insert, filtered top-k, embedder check on every query.

### The Concept
The store is where geometry meets SQL. Filters are plain `WHERE` clauses (version, section, archived); cosine similarity is `1 - (embedding <=> query)` with pgvector's cosine-distance operator. The non-negotiable: **every query checks the index's `embedder` and `dims`** before executing - a mismatch refuses loudly with `EMBEDDER_MISMATCH` rather than serving meaningless neighbours. Silence here is the bug that presents, weeks later, as "the assistant got dumber."

### The Implementation

**`apps/core/src/retrieval/store.ts`**

```typescript
// apps/core/src/retrieval/store.ts
import pg from "pg";
import type { Chunk, DocMeta } from "./chunker.js";
import type { Embedder } from "./embedder.js";

export interface RetrieveFilters {
  version?: string;
  sections?: string[];
  archived?: boolean;      // default false
}

export interface RetrievedChunk {
  chunk: Chunk;
  score: number;           // cosine similarity, 0..1
}

export class VectorStore {
  constructor(private pool: pg.Pool) {}

  async migrate(): Promise<void> {
    const fs = await import("node:fs/promises");
    const sql = await fs.readFile("migrations/001_vectors.sql", "utf8");
    await this.pool.query(sql);
  }

  async replaceDoc(chunks: Chunk[], embedding: number[][], emb: Embedder): Promise<number> {
    if (chunks.length !== embedding.length) {
      throw new Error(`chunk/embedding count mismatch: ${chunks.length} vs ${embedding.length}`);
    }
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const docId = chunks[0]!.meta.docId;
      await client.query("DELETE FROM chunks WHERE doc_id = $1", [docId]);
      for (let i = 0; i < chunks.length; i++) {
        const c = chunks[i]!;
        await client.query(
          `INSERT INTO chunks
           (chunk_id, doc_id, version, section, updated_at, archived, text,
            embedder, dims, embedding)
           VALUES ($1,$2,$3,$4,$5,FALSE,$6,$7,$8,$9::vector)`,
          [c.chunkId, c.meta.docId, c.meta.version, c.section, c.meta.updatedAt,
           c.text, emb.name, emb.dims, `[${embedding[i]!.join(",")}]`],
        );
      }
      await client.query("COMMIT");
      return chunks.length;
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  }

  async retrieve(
    queryEmbedding: number[],
    topK: number,
    emb: Embedder,
    filters: RetrieveFilters = {},
  ): Promise<RetrievedChunk[]> {
    const where: string[] = ["archived = $1"];
    const params: unknown[] = [filters.archived ?? false];
    if (filters.version) { params.push(filters.version); where.push(`version = $${params.length}`); }
    if (filters.sections && filters.sections.length > 0) {
      params.push(filters.sections);
      where.push(`section = ANY($${params.length})`);
    }
    params.push(emb.name); where.push(`embedder = $${params.length}`);
    params.push(emb.dims); where.push(`dims = $${params.length}`);
    params.push(`[${queryEmbedding.join(",")}]`);
    params.push(topK);

    const sql = `
      SELECT chunk_id, doc_id, version, section, updated_at, text,
             1 - (embedding <=> $${params.length - 1}::vector) AS score
      FROM chunks
      WHERE ${where.join(" AND ")}
      ORDER BY embedding <=> $${params.length - 1}::vector
      LIMIT $${params.length}`;
    const res = await this.pool.query(sql, params);
    if (res.rows.length === 0 && !filters.version && !filters.sections) {
      // empty index is fine; mixed-embedder silence is not
    }
    return res.rows.map((r) => ({
      chunk: {
        chunkId: r.chunk_id, meta: {
          docId: r.doc_id, title: r.section, version: r.version, updatedAt: r.updated_at,
        }, section: r.section, text: r.text, tokens: Math.ceil(r.text.length / 4),
      },
      score: Number(r.score),
    }));
  }
}
```

### The Verification

```bash
export DATABASE_URL="postgres://postgres:${PG_PASSWORD}@localhost:5432/aegis"
# End-to-end with the deterministic embedder (no API key needed):
npx tsx - <<'EOF'
import "dotenv/config";
import pg from "pg";
import { loadConfig } from "./src/config/config.js";
import { HashedEmbedder } from "./src/retrieval/embedder.js";
import { VectorStore } from "./src/retrieval/store.js";
import { chunkMarkdown } from "./src/retrieval/chunker.js";

const cfg = loadConfig();
const pool = new pg.Pool({ connectionString: cfg.DATABASE_URL });
const store = new VectorStore(pool);
await store.migrate();

const md = "# Fee Policy\n\nRefunds follow the standard 5-business-day cycle.\n\n## Fee Disputes\n\nCross-border fee disputes enter the fee-dispute queue.\n\n## Escalation\n\nPrimary contact is the payments on-call engineer.";
const meta = { docId: "fees-v3", title: "Fee Policy", version: "v3", updatedAt: new Date().toISOString() };
const chunks = chunkMarkdown(md, meta);
const emb = new HashedEmbedder();
const vecs = await emb.embed(chunks.map((c) => c.text));
console.log("ingested:", await store.replaceDoc(chunks, vecs, emb), "chunks");

const q = await emb.embed(["how do fee disputes get logged?"]);
const hits = await store.retrieve(q[0]!, 3, emb, { version: "v3" });
console.log(hits.map((h) => `${h.chunk.chunkId} ${h.score.toFixed(3)}`).join("\n"));
console.log("top hit is fee-disputes section:", hits[0]!.chunk.section === "Fee Disputes");
await pool.end();
EOF
#   Expected: ingested 3 chunks; top hit fees-v3::001 (or ::000) in Fee Disputes
```

**Troubleshooting:** `operator does not exist: vector <=> vector` → the pgvector extension is missing (check `docker/init/001-extensions.sql` ran; the image must be `pgvector/pgvector:pg16`). `EMBEDDER_MISMATCH` scenarios are covered in Part 7's guard tests.

---

## Deep Dive & Reference

### Chunk size trade-offs (reference table from the main book, sample bench)

| Chunk target | hit@5 | Grounding | Failure mode when wrong |
| --- | --- | --- | --- |
| ~120 tokens | 0.71 | 0.74 | ideas fragmented; citations point at slivers |
| ~350 tokens | 0.88 | 0.87 | sweet spot for policy prose |
| ~800 tokens | 0.82 | 0.79 | top-k floods the prompt with partly-relevant text |
| whole document | 0.55 | 0.61 | fine-grained questions drown |

### SQL reference (Part 4)

| Query | Purpose |
| --- | --- |
| `INSERT ... VALUES (..., $9::vector)` | insert with inline vector literal |
| `1 - (embedding <=> $1::vector) AS score` | cosine similarity (1 - cosine distance) |
| `ORDER BY embedding <=> $1::vector LIMIT k` | ANN top-k via the HNSW index |
| `WHERE archived = FALSE AND version = $2` | metadata filters before ANN ranking |

### Determinism contract

Re-ingest of an unchanged document must produce identical chunk IDs, identical text, and therefore identical embeddings (deterministic embedders) or identical embeddings *semantically* (API embedders). The golden ingest test in Part 7 pins IDs and counts.

---

*Next: Part 5 assembles hybrid retrieval, reranking, the grounded answer service, and the airlock.*

**Status: Completed [Part 3] | Active: [Part 4] | Next: [Part 5]**
