# Part 1 — Setup and Architecture

**Status: Completed [Part 0] | Active: [Part 1] | Next: [Part 2]**

> Series: **Build Aegis Assist**. Companion: *AI Engineering: From Prompt to Production* Chapters 2-3 and Workbook Lab 1.

---

## Step 1.1 — The Typed Service Skeleton

### The Target
Files created in this step: `apps/core/package.json`, `apps/core/tsconfig.json`, `apps/core/src/server.ts`, root `.env.example`. Behaviour: an HTTP server that starts only with valid configuration and answers `/healthz`.

### The Concept
A production service begins with two unglamorous decisions that determine everything later. First, **configuration is a schema, not a pile of `process.env` reads** - because the most expensive bug class in environment handling is the silent default: a missing variable that "works" in dev and detonates in staging. We validate config at boot with zod and *throw with a readable message*, so the service cannot half-start. Second, **the HTTP surface is boring on purpose**: Fastify gives us schema-validated routes and structured logging out of the box, so our effort goes to the AI parts. Think of this step as building the airport before buying planes: runways, lights, and a control tower that refuses to open in fog.

### The Implementation

**`apps/core/package.json`**

```json
{
  "name": "@aegis/core",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "tsx watch src/server.ts",
    "build": "tsc -p tsconfig.json",
    "start": "node dist/server.js",
    "typecheck": "tsc -p tsconfig.json --noEmit",
    "test": "node --import tsx --test src/**/*.test.ts"
  },
  "dependencies": {
    "dotenv": "^16.4.5",
    "fastify": "^5.2.0",
    "pg": "^8.13.0",
    "zod": "^3.24.1"
  },
  "devDependencies": {
    "@types/node": "^22.10.2",
    "@types/pg": "^8.11.10",
    "tsx": "^4.19.2",
    "typescript": "^5.7.2"
  }
}
```

**`apps/core/tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "Node16",
    "moduleResolution": "Node16",
    "outDir": "dist",
    "rootDir": "src",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "skipLibCheck": true,
    "declaration": true,
    "sourceMap": true
  },
  "include": ["src/**/*.ts"]
}
```

**`apps/core/src/config/config.ts`** — typed config that fails fast:

```typescript
// apps/core/src/config/config.ts
import { z } from "zod";

const ConfigSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  LLM_BASE_URL: z.string().url(),
  LLM_API_KEY: z.string().min(1),
  LLM_MODEL: z.string().default("gpt-4o-mini"),
  LLM_EMBED_MODEL: z.string().default("text-embedding-3-small"),
  DATABASE_URL: z.string().startsWith("postgres://"),
  MONTHLY_TOKEN_BUDGET: z.coerce.number().int().positive().default(2_000_000),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
});

export type Config = z.infer<typeof ConfigSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = ConfigSchema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    throw new Error(
      `Invalid configuration - ${problems}. ` +
      `Copy .env.example to .env and fill the values.`
    );
  }
  return parsed.data;
}
```

**`apps/core/src/server.ts`** — the boring-but-safe HTTP surface:

```typescript
// apps/core/src/server.ts
import "dotenv/config";
import Fastify from "fastify";
import { loadConfig } from "./config/config.js";

const cfg = loadConfig();          // throws a readable error before any route exists
const app = Fastify({ logger: false }); // we log ourselves, structured, in Part 2

app.get("/healthz", async () => ({
  status: "ok",
  service: "aegis-core",
  version: "0.1.0",
  uptimeSeconds: Math.round(process.uptime()),
}));

app.listen({ port: cfg.PORT, host: "0.0.0.0" })
  .then(() => console.log(JSON.stringify({
    event: "boot", port: cfg.PORT, model: cfg.LLM_MODEL, log_level: cfg.LOG_LEVEL,
  })))
  .catch((err) => { console.error(err); process.exit(1); });
```

**`.env.example`** (committed; `.env` never is):

```bash
# aegis-assist/.env.example - copy to .env and fill in real values
PORT=8080
LLM_BASE_URL=https://api.openai.com/v1
LLM_API_KEY=
LLM_MODEL=gpt-4o-mini
LLM_EMBED_MODEL=text-embedding-3-small
DATABASE_URL=postgres://postgres:change-me@localhost:5432/aegis
MONTHLY_TOKEN_BUDGET=2000000
LOG_LEVEL=info
```

### The Verification

```bash
cd apps/core && npm install
npx tsx -e "import('dotenv/config');"   # dotenv resolves
# 1. Fail-fast proof: no DATABASE_URL set yet
unset DATABASE_URL; npx tsx src/server.ts
#   Expected: throws "Invalid configuration - DATABASE_URL: must start with..."
# 2. Happy path with a temporary stub value
export DATABASE_URL="postgres://postgres:x@localhost:5432/aegis"
export LLM_API_KEY="stub-for-boot-test"
npx tsx src/server.ts &   # then:
curl -s localhost:8080/healthz | jq .
#   Expected: {"status":"ok","service":"aegis-core",...}
kill %1
```

**Troubleshooting:** `Unknown file extension ".ts"` → use `npx tsx`, not `node`, in dev. `must start with "postgres://"` → the schema is working as designed; fix the env value, not the schema.

---

## Step 1.2 — The Local Topology: PostgreSQL + pgvector via Compose

### The Target
`docker/docker-compose.yml` and `docker/init/001-extensions.sql`. Behaviour: `docker compose up` yields a healthy pgvector database reachable from the core service.

### The Concept
Retrieval needs a vector store, and we deliberately choose **pgvector inside PostgreSQL** over a dedicated vector database: one operational surface, ACID transactions with the rest of your data, and `WHERE` clauses on metadata for free (the metadata filter you will meet in Part 4 is plain SQL). Compose gives us the *same shapes* locally as in production later - same image tags, same env file pattern - which is how configuration drift dies young.

### The Implementation

**`docker/docker-compose.yml`**

```yaml
services:
  postgres:
    image: pgvector/pgvector:pg16
    environment:
      POSTGRES_PASSWORD: ${PG_PASSWORD:?set PG_PASSWORD in .env}
      POSTGRES_DB: aegis
    ports: ["5432:5432"]
    volumes:
      - pgdata:/var/lib/postgresql/data
      - ./init:/docker-entrypoint-initdb.d:ro
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres -d aegis"]
      interval: 5s
      timeout: 3s
      retries: 10

  core:
    build:
      context: ..
      dockerfile: docker/Dockerfile   # built in Part 8; placeholder-free even now
    profiles: ["full"]                # optional until Part 8
    env_file: ../.env
    ports: ["8080:8080"]
    depends_on:
      postgres:
        condition: service_healthy

volumes:
  pgdata: {}
```

**`docker/init/001-extensions.sql`**

```sql
-- Runs on first container init only.
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pg_trgm;   -- trigram fallback for keyword search (Part 5)
```

Add to `.env` (and `.env.example`): `PG_PASSWORD=change-me`, and set `DATABASE_URL=postgres://postgres:${PG_PASSWORD}@localhost:5432/aegis`.

### The Verification

```bash
docker compose -f docker/docker-compose.yml up -d postgres
docker compose -f docker/docker-compose.yml ps          # postgres: healthy
docker compose -f docker/docker-compose.yml exec postgres \
  psql -U postgres -d aegis -c "SELECT extname FROM pg_extension;"
#   Expected rows include: vector, pg_trgm
psql "postgres://postgres:${PG_PASSWORD}@localhost:5432/aegis" \
  -c "CREATE TABLE IF NOT EXISTS _probe(t text); INSERT INTO _probe VALUES('ok'); SELECT * FROM _probe; DROP TABLE _probe;"
```

**Troubleshooting:** port 5432 taken by a local Postgres → change the host-side mapping to `5433:5432` and update `DATABASE_URL`. `extension "vector" is not available` → you are on a plain `postgres:16` image; switch to `pgvector/pgvector:pg16`.

---

## Step 1.3 — First Migration and the Health Check That Tells the Truth

### The Target
`apps/core/migrations/001_vectors.sql` (schema skeleton), `apps/core/src/health/routes.ts`. Behaviour: `/healthz` reports database connectivity truthfully (`degraded` when Postgres is down - never a lie of "ok").

### The Concept
A health check that only checks the process is a tautology: the process is obviously alive, it is answering. The check that saves your Saturday night verifies **one cheap dependency** (database round-trip) and reports three states: `ok`, `degraded` (process fine, dependency not), `error`. Cheap matters: run it every 30 seconds from the orchestrator without guilt.

### The Implementation

**`apps/core/migrations/001_vectors.sql`**

```sql
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS chunks (
  chunk_id   TEXT PRIMARY KEY,        -- "fees-v3::003" (stable contract)
  doc_id     TEXT NOT NULL,
  version    TEXT NOT NULL,
  section    TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  archived   BOOLEAN NOT NULL DEFAULT FALSE,
  text       TEXT NOT NULL,
  embedder   TEXT NOT NULL,           -- same-embedder rule (Part 4)
  dims       INTEGER NOT NULL,
  embedding  vector(1536) NOT NULL
);

CREATE INDEX IF NOT EXISTS chunks_vec
  ON chunks USING hnsw (embedding vector_cosine_ops);
```

**`apps/core/src/health/routes.ts`**

```typescript
// apps/core/src/health/routes.ts
import type { FastifyInstance } from "fastify";
import pg from "pg";

export function registerHealth(app: FastifyInstance, databaseUrl: string): void {
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 2 });

  app.get("/healthz", async (_req, reply) => {
    const t0 = Date.now();
    let db: "ok" | "degraded" = "degraded";
    try {
      await pool.query("SELECT 1");
      db = "ok";
    } catch {
      db = "degraded";       // truth, not optimism
    }
    const status = db === "ok" ? 200 : 503;
    return reply.code(status).send({
      status: db === "ok" ? "ok" : "degraded",
      service: "aegis-core",
      version: "0.1.0",
      db,
      dbProbeMs: Date.now() - t0,
      uptimeSeconds: Math.round(process.uptime()),
    });
  });
}
```

Wire it into `server.ts`: replace the inline route with `registerHealth(app, cfg.DATABASE_URL);`.

### The Verification

```bash
export DATABASE_URL="postgres://postgres:${PG_PASSWORD}@localhost:5432/aegis"
export LLM_API_KEY="stub-for-boot-test"
npx tsx src/server.ts &
curl -s localhost:8080/healthz | jq -c .          # {"status":"ok","db":"ok",...}
docker compose -f ../../docker/docker-compose.yml stop postgres
sleep 2 && curl -s localhost:8080/healthz | jq -c .   # {"status":"degraded","db":"degraded"}
docker compose -f ../../docker/docker-compose.yml start postgres
kill %1
```

---

## Deep Dive & Reference

### Trade-off: pgvector vs dedicated vector DB

| Dimension | pgvector (our choice) | Dedicated vector DB |
| --- | --- | --- |
| Operational surface | One database you already run | One more stateful system |
| Metadata filters | Plain SQL `WHERE` | Vendor-specific filter DSL |
| Transactions with business data | Native | Cross-system (eventual) |
| Scale ceiling | Millions of chunks on decent hardware | Billions (with effort) |
| When we would switch | Recall/latency SLAs break at scale | Only when measurements demand it |

### Config reference (Part 1)

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | 8080 | HTTP port |
| `LLM_BASE_URL` | — | OpenAI-compatible base URL (no trailing `/chat/completions`) |
| `LLM_API_KEY` | — | required; boot fails without it |
| `LLM_MODEL` / `LLM_EMBED_MODEL` | gpt-4o-mini / text-embedding-3-small | chat + embedding models |
| `DATABASE_URL` | — | must start `postgres://` |
| `MONTHLY_TOKEN_BUDGET` | 2,000,000 | ledger fuse (Part 2) |
| `LOG_LEVEL` | info | debug/info/warn/error |

### CLI reference (Part 1)

| Command | Purpose |
| --- | --- |
| `npm run dev` | watch-mode dev server |
| `npm run typecheck` | strict TS gate (CI runs this) |
| `docker compose up -d postgres` | start the database |
| `curl -s localhost:8080/healthz \| jq .` | honest health probe |

---

*Next: Part 2 builds the LLM gateway (timeout, retry, token ledger, structured logs), the prompt registry, and the streaming chat endpoint.*

**Status: Completed [Part 0] | Active: [Part 1] | Next: [Part 2]**
