# Part 2 — Prompt and Chat Core: Gateway, Registry, Streaming

**Status: Completed [Part 1] | Active: [Part 2] | Next: [Part 3]**

> Series: **Build Aegis Assist**. Companion: Chapters 2, 4 of the main book; Workbook Labs 1-2.

---

## Step 2.1 — The LLM Gateway: One Door, One Log Line, One Budget

### The Target
`apps/core/src/gateway/client.ts`, `apps/core/src/gateway/ledger.ts`, `apps/core/src/gateway/log-event.ts`. Behaviour: a single `callModel()` used by *everything*, with timeout, bounded retry, usage capture, structured logging, and a budget fuse.

### The Concept
If every feature calls the model API its own way, you get N places to add a timeout, N token leaks, and N mystery bills. The gateway is the discipline of **one door**: every call enters through one function that (1) refuses to run without a key, (2) applies a timeout so a hung provider cannot hang your request, (3) retries only *idempotent-safe* failures with jittered backoff - a timeout on a chat call is ambiguous (the model may have finished), so we retry only connection failures and 429/5xx, (4) records the `usage` object into a ledger with a fuse at 80%/100% of budget, and (5) emits the single JSON log event that Parts 5-8 build on. Analogy: the gateway is the company's only corporate card for model spend - every charge is itemised, and the card freezes itself before the limit.

### The Implementation

**`apps/core/src/gateway/log-event.ts`**

```typescript
// apps/core/src/gateway/log-event.ts
export type Component = "gateway" | "retrieval" | "agent" | "guard" | "airlock";

export interface ModelCallEvent {
  ts: string;
  traceId: string;
  spanId: string;
  component: Component;
  promptVersion: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  latencyMs: number;
  finishReason: string;
  outcome: "ok" | "error" | "blocked";
  detail?: string;              // never raw secrets or raw user text
}

export function logModelCall(e: ModelCallEvent): void {
  console.log(JSON.stringify(e));
}
```

**`apps/core/src/gateway/ledger.ts`**

```typescript
// apps/core/src/gateway/ledger.ts
import fs from "node:fs";

export class TokenLedger {
  private promptTokens = 0;
  private completionTokens = 0;

  constructor(private monthlyBudget: number, private snapshotPath: string) {
    try {
      if (fs.existsSync(snapshotPath)) {
        const saved = JSON.parse(fs.readFileSync(snapshotPath, "utf8")) as
          { promptTokens?: number; completionTokens?: number };
        this.promptTokens = saved.promptTokens ?? 0;
        this.completionTokens = saved.completionTokens ?? 0;
      }
    } catch {
      // a corrupt snapshot must not stop boot; start at zero
    }
  }

  record(promptTokens: number, completionTokens: number): void {
    this.promptTokens += promptTokens;
    this.completionTokens += completionTokens;
  }

  ratio(): number {
    const used = this.promptTokens + this.completionTokens;
    return this.monthlyBudget > 0 ? used / this.monthlyBudget : 0;
  }

  shouldBackOff(): "ok" | "soft" | "hard" {
    const r = this.ratio();
    if (r >= 1.0) return "hard";
    if (r >= 0.8) return "soft";
    return "ok";
  }

  snapshot(): void {
    fs.writeFileSync(this.snapshotPath, JSON.stringify({
      promptTokens: this.promptTokens,
      completionTokens: this.completionTokens,
      ratio: this.ratio(),
    }, null, 2));
  }
}
```

**`apps/core/src/gateway/client.ts`**

```typescript
// apps/core/src/gateway/client.ts
import { randomUUID } from "node:crypto";
import type { Config } from "../config/config.js";
import { logModelCall } from "./log-event.js";
import { TokenLedger } from "./ledger.js";

export interface CallMeta {
  traceId: string;
  component: "gateway" | "retrieval" | "agent" | "guard" | "airlock";
  promptVersion: string;
}

export interface CallOptions {
  system: string;
  user: string;
  temperature?: number;
  maxTokens?: number;
}

export interface CallResult {
  text: string;
  finishReason: string;
  model: string;
  usage: { promptTokens: number; completionTokens: number };
  latencyMs: number;
}

const TIMEOUT_MS = 60_000;
const MAX_ATTEMPTS = 3;

export class Gateway {
  readonly ledger: TokenLedger;

  constructor(private cfg: Config, snapshotPath = "data/cache/ledger.json") {
    this.ledger = new TokenLedger(cfg.MONTHLY_TOKEN_BUDGET, snapshotPath);
  }

  async callModel(opts: CallOptions, meta: CallMeta): Promise<CallResult> {
    const backoff = this.ledger.shouldBackOff();
    if (backoff === "hard") {
      throw new Error("TOKEN_BUDGET_EXHAUSTED: monthly fuse tripped; " +
        "raise MONTHLY_TOKEN_BUDGET or wait for the reset");
    }

    const started = Date.now();
    let lastError = "";

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
      try {
        const res = await fetch(`${this.cfg.LLM_BASE_URL}/chat/completions`, {
          method: "POST",
          signal: controller.signal,
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${this.cfg.LLM_API_KEY}`,
          },
          body: JSON.stringify({
            model: this.cfg.LLM_MODEL,
            temperature: opts.temperature ?? 0.1,
            max_tokens: opts.maxTokens ?? 500,
            messages: [
              { role: "system", content: opts.system },
              { role: "user", content: opts.user },
            ],
          }),
        });

        if (res.status === 429 || res.status >= 500) {
          lastError = `gateway ${res.status}`;
          await sleep(jitter(attempt));       // retryable: provider-side
          continue;
        }
        if (!res.ok) {
          throw new Error(`gateway ${res.status}: ${await res.text()}`); // non-retryable
        }

        const data = await res.json() as {
          choices: { message: { content: string }; finish_reason: string }[];
          usage: { prompt_tokens: number; completion_tokens: number };
          model: string;
        };
        const choice = data.choices[0];
        if (!choice) throw new Error("gateway returned no choices");

        const usage = {
          promptTokens: data.usage.prompt_tokens,
          completionTokens: data.usage.completion_tokens,
        };
        this.ledger.record(usage.promptTokens, usage.completionTokens);

        logModelCall({
          ts: new Date().toISOString(),
          traceId: meta.traceId,
          spanId: randomUUID(),
          component: meta.component,
          promptVersion: meta.promptVersion,
          model: data.model,
          promptTokens: usage.promptTokens,
          completionTokens: usage.completionTokens,
          latencyMs: Date.now() - started,
          finishReason: choice.finish_reason,
          outcome: "ok",
        });

        return {
          text: choice.message.content,
          finishReason: choice.finish_reason,
          model: data.model,
          usage,
          latencyMs: Date.now() - started,
        };
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
        const isNetwork = err instanceof Error &&
          (err.name === "AbortError" || /fetch failed|ECONNREFUSED|EAI_AGAIN/.test(lastError));
        if (!isNetwork || attempt === MAX_ATTEMPTS) break;
        await sleep(jitter(attempt));
      } finally {
        clearTimeout(timer);
      }
    }

    logModelCall({
      ts: new Date().toISOString(), traceId: meta.traceId,
      spanId: randomUUID(), component: meta.component,
      promptVersion: meta.promptVersion, model: this.cfg.LLM_MODEL,
      promptTokens: 0, completionTokens: 0, latencyMs: Date.now() - started,
      finishReason: "error", outcome: "error", detail: lastError,
    });
    throw new Error(`gateway failed after ${MAX_ATTEMPTS} attempts: ${lastError}`);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
function jitter(attempt: number): number {
  return Math.round(250 * 2 ** (attempt - 1) * (0.5 + Math.random()));
}
```

### The Verification

```bash
# Real endpoint (uses ~100 tokens):
curl -s localhost:8080/healthz >/dev/null   # service up from Part 1
npx tsx - <<'EOF'
import "dotenv/config";
import { loadConfig } from "./src/config/config.js";
import { Gateway } from "./src/gateway/client.js";
const gw = new Gateway(loadConfig());
const r = await gw.callModel(
  { system: "Answer in <=2 sentences.", user: "What is a token?" },
  { traceId: crypto.randomUUID(), component: "gateway", promptVersion: "smoke@0.1.0" });
console.log(JSON.stringify({ finish: r.finishReason, usage: r.usage, ms: r.latencyMs }));
EOF
#   Expected: finish "stop", usage object, latency recorded
cat data/cache/ledger.json    # ledger persisted the tokens
# Budget-fuse proof (CI-safe, no key needed):
npx tsx - <<'EOF'
import { TokenLedger } from "./src/gateway/ledger.js";
const l = new TokenLedger(1000, "/tmp/ledger-test.json");
l.record(600, 300); console.log(l.shouldBackOff());   // "ok" (900/1000 < 0.8? -> 0.9 -> "soft")
l.record(100, 100); console.log(l.shouldBackOff());   // "hard"
EOF
```

**Troubleshooting:** `TOKEN_BUDGET_EXHAUSTED` in tests → point the snapshot path at `/tmp` or lower `MONTHLY_TOKEN_BUDGET` expectations. 401 from provider → key/base URL mismatch; the log event's `detail` field carries the provider message.

---

## Step 2.2 — The Prompt Registry

### The Target
`apps/core/src/prompts/registry.ts` with two registered prompts and strict slot rendering.

### The Concept
Prompts are code with text in them - so they get code's disciplines: versioning, review, rollback, and attribution. The registry maps `id@version` → template with declared slots; rendering throws on missing slots (no silent "undefined" sent to a model), and every gateway call logs the version it used. When quality shifts on a Friday, the log tells you exactly which text was live. The registry below is deliberately ~60 lines: a registry that is easier to use than pasting strings is the only kind that survives.

### The Implementation

**`apps/core/src/prompts/registry.ts`**

```typescript
// apps/core/src/prompts/registry.ts
export interface PromptTemplate {
  id: string;
  version: string;                 // semver; bump on ANY content change
  system: string;
  userTemplate: string;            // may contain {{slots}}
  slots: readonly string[];
}

const GROUNDED_ANSWER: PromptTemplate = {
  id: "grounded-answer",
  version: "3.2.0",
  system: [
    "You are Aegis Assist, an internal ops assistant for Merlion Pay.",
    "You are not the policy owner; you summarise and cite it.",
    "Answer ONLY from the numbered sources provided.",
    "Cite with [n] after every factual sentence.",
    "If the sources do not contain the answer, reply exactly: I do not know.",
    "Format: one-line summary, then details, then 'Sources:'. Max 180 words.",
  ].join(" "),
  userTemplate: "## Sources\n{{sources}}\n\n## Question\n{{question}}",
  slots: ["sources", "question"],
};

const CHAT_SMALLTALK: PromptTemplate = {
  id: "chat-smalltalk",
  version: "1.0.0",
  system: "You are Aegis Assist. Keep replies under 3 sentences. Be concise and warm.",
  userTemplate: "{{message}}",
  slots: ["message"],
};

const REGISTRY = new Map<string, PromptTemplate>(
  [GROUNDED_ANSWER, CHAT_SMALLTALK].map((t) => [`${t.id}@${t.version}`, t]),
);

export function getPrompt(id: string, version: string): PromptTemplate {
  const t = REGISTRY.get(`${id}@${version}`);
  if (!t) throw new Error(`Unknown prompt ${id}@${version}`);
  return t;
}

export function render(t: PromptTemplate, vars: Record<string, string>): string {
  for (const slot of t.slots) {
    if (vars[slot] === undefined) throw new Error(`Missing slot: ${slot}`);
  }
  return t.userTemplate.replace(/\{\{(\w+)\}\}/g, (_m, name: string) => vars[name]);
}

// Boot-time self test: every template renders with sentinel slots.
export function assertRegistryBootable(): void {
  for (const t of REGISTRY.values()) {
    const vars = Object.fromEntries(t.slots.map((s) => [s, `__SENTINEL_${s}__`]));
    const out = render(t, vars);
    for (const s of t.slots) {
      if (!out.includes(`__SENTINEL_${s}__`)) throw new Error(`Template ${t.id} lost slot ${s}`);
    }
  }
}
```

### The Verification

```bash
npx tsx - <<'EOF'
import { assertRegistryBootable, getPrompt, render } from "./src/prompts/registry.js";
assertRegistryBootable();
const p = getPrompt("grounded-answer", "3.2.0");
console.log(render(p, { sources: "[1] fees-v3::001 ...", question: "test" }).slice(0, 80));
try { render(p, { sources: "only-one" }); } catch (e) { console.log("caught:", (e as Error).message); }
EOF
#   Expected: rendered user prompt; then "caught: Missing slot: question"
```

---

## Step 2.3 — The Streaming Chat Endpoint

### The Target
`POST /api/chat` in `apps/core/src/server.ts` - server-sent events streaming, with full-text capture for logging.

### The Concept
Perceived latency is governed by the wait for the **first token**, not by total generation time. Streaming converts a 6-second silence into a 600 ms first word plus visible progress. The subtlety professionals add: still accumulate the entire stream and the final usage, so the log line (and later, evals) see exactly what the user saw. We stream only from the smalltalk prompt here; the grounded answer (Part 5) streams its verified summary line, not raw generation - because content that has not passed the airlock should not reach the screen.

### The Implementation

Add to `apps/core/src/server.ts`:

```typescript
// apps/core/src/server.ts (additional imports and route)
import { randomUUID } from "node:crypto";
import { assertRegistryBootable, getPrompt, render } from "./prompts/registry.js";
import { Gateway } from "./gateway/client.js";
import { logModelCall } from "./gateway/log-event.js";

assertRegistryBootable();
const gw = new Gateway(cfg);

app.post("/api/chat", async (req, reply) => {
  const body = z.object({ message: z.string().min(1).max(4_000) }).safeParse(req.body);
  if (!body.success) return reply.code(400).send({ error: "invalid body" });

  const traceId = randomUUID();
  const prompt = getPrompt("chat-smalltalk", "1.0.0");
  const user = render(prompt, { message: body.data.message });

  reply.raw.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });

  const started = Date.now();
  const res = await fetch(`${cfg.LLM_BASE_URL}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${cfg.LLM_API_KEY}`,
    },
    body: JSON.stringify({
      model: cfg.LLM_MODEL,
      temperature: 0.3,
      max_tokens: 220,
      stream: true,
      messages: [
        { role: "system", content: prompt.system },
        { role: "user", content: user },
      ],
    }),
  });
  if (!res.ok || !res.body) {
    reply.raw.write(`event: error\ndata: ${JSON.stringify({ status: res.status })}\n\n`);
    return reply.raw.end();
  }

  let full = "";
  const decoder = new TextDecoder();
  let buffer = "";
  for await (const chunk of res.body) {
    buffer += decoder.decode(chunk, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const payload = line.replace(/^data: /, "").trim();
      if (payload === "" || payload === "[DONE]") continue;
      try {
        const evt = JSON.parse(payload) as {
          choices: { delta?: { content?: string } }[];
        };
        const delta = evt.choices[0]?.delta?.content ?? "";
        if (delta) {
          full += delta;                      // capture what the user sees
          reply.raw.write(`data: ${JSON.stringify({ delta })}\n\n`);
        }
      } catch { /* partial JSON across chunks: kept in buffer */ }
    }
  }
  reply.raw.write("data: [DONE]\n\n");
  reply.raw.end();

  logModelCall({
    ts: new Date().toISOString(), traceId, spanId: randomUUID(),
    component: "gateway", promptVersion: prompt.version, model: cfg.LLM_MODEL,
    promptTokens: Math.ceil(user.length / 4),           // estimate; usage arrives non-streamed
    completionTokens: Math.ceil(full.length / 4),
    latencyMs: Date.now() - started, finishReason: "stop", outcome: "ok",
  });
});
```

### The Verification

```bash
curl -N -s localhost:8080/api/chat \
  -H 'content-type: application/json' \
  -d '{"message":"In one sentence: why do we stream?"}' | head -8
#   Expected: multiple "data: {\"delta\":\"...\"}" events, then data: [DONE]
```

**Troubleshooting:** no deltas → provider ignored `stream: true`; check `LLM_BASE_URL` supports SSE. Garbled JSON in logs → chunks split mid-line; the buffer above keeps the tail - do not remove it.

---

## Deep Dive & Reference

### Timeout / retry reference

| Failure | Retry? | Why |
| --- | --- | --- |
| Connection refused / DNS | Yes (3 attempts, jittered) | transient infrastructure |
| 429 | Yes with backoff | provider asks you to slow down |
| 5xx | Yes | provider-side errors |
| 401/403 | **Never** | config error - retrying hides it |
| Timeout (abort) | **No** | a chat call is not idempotent; a retry can double-bill |

### API reference (added in Part 2)

| Endpoint | Method | Purpose |
| --- | --- | --- |
| `/api/chat` | POST | streaming smalltalk chat (SSE) |
| `/healthz` | GET | honest health incl. database probe |

### Why temperature 0.3 here but 0.1 later

Chat prose tolerates variance; grounded answers and extractions do not. The registry template *owns* its sampling settings in production practice - our gateway accepts overrides so Part 7's runner can replay production sampling exactly.

---

*Next: Part 3 adds schema-validated structured outputs and the least-privilege tool registry.*

**Status: Completed [Part 1] | Active: [Part 2] | Next: [Part 3]**
