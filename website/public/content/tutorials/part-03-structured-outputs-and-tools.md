# Part 3 — Structured Outputs and Tools

**Status: Completed [Part 2] | Active: [Part 3] | Next: [Part 4]**

> Series: **Build Aegis Assist**. Companion: Chapter 6 of the main book; Workbook Lab 4.

---

## Step 3.1 — The Alert-Triage Extractor (Schema + Validate + One Repair Pass)

### The Target
`apps/core/src/structure/extract.ts`. Behaviour: alert text in, `TriageVerdict` JSON out - validated at the boundary, exactly one repair pass, loud failure otherwise.

### The Concept
Whenever a *program* is the next reader of a model's output, prose is a bug factory. The recipe has four moves: define a schema with **enums and bounds** (most "the model returned garbage" is really "the model was allowed to return anything"), include the schema in the prompt, **validate** the reply against the schema, and on failure run **exactly one repair pass** that shows the model its own validation errors - then fail loudly. One pass, never a loop: a model that cannot fix its JSON in one corrective round needs a smaller task, not more patience. Analogy: you are the editor, not the ghostwriter - you return marked-up copy once, and if the writer still fails, you escalate.

### The Implementation

**`apps/core/src/structure/extract.ts`**

```typescript
// apps/core/src/structure/extract.ts
import { z } from "zod";

export const TriageVerdict = z.object({
  severity: z.enum(["low", "medium", "high", "critical"]),
  summary: z.string().min(10).max(280),
  recommended_action: z.string().min(10).max(280),
  confidence: z.number().min(0).max(1),
  needs_human: z.boolean(),
});
export type TriageVerdict = z.infer<typeof TriageVerdict>;

const SCHEMA_HINT = [
  '{"severity":"low|medium|high|critical",',
  ' "summary":string (10-280 chars),',
  ' "recommended_action":string (10-280 chars),',
  ' "confidence":number between 0 and 1,',
  ' "needs_human":boolean}',
].join("");

export async function extractTriageVerdict(
  callModel: (prompt: string) => Promise<string>,
  alertText: string,
): Promise<TriageVerdict> {
  const instruction = [
    "Extract a triage verdict for the alert below.",
    "Respond with ONLY a JSON object matching exactly this schema:",
    SCHEMA_HINT,
    "No markdown fences, no commentary - JSON only.",
    "",
    "ALERT:",
    alertText,
  ].join("\n");

  const first = await callModel(instruction);
  const parsed = TriageVerdict.safeParse(safeJson(first));
  if (parsed.success) return parsed.data;

  // ONE repair pass: show the model its own mistakes, then stop.
  const issues = parsed.error.issues
    .map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
  const repair = await callModel(
    `${instruction}\n\nYour previous reply failed validation: ${issues}\n` +
    `Return corrected JSON only.`
  );
  const second = TriageVerdict.safeParse(safeJson(repair));
  if (second.success) return second.data;
  throw new Error(`structured extraction failed validation twice: ${issues}`);
}

function safeJson(text: string): unknown {
  const cleaned = text.trim()
    .replace(/^```(?:json)?/m, "")
    .replace(/```$/m, "")
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    throw new Error("reply was not parseable JSON");
  }
}
```

Wire it to the gateway in `server.ts` (the adapter keeps the extractor testable with a `MockLLM`):

```typescript
// apps/core/src/server.ts (route)
const triageBody = z.object({ alert: z.string().min(1).max(10_000) });

app.post("/api/triage", async (req, reply) => {
  const body = triageBody.safeParse(req.body);
  if (!body.success) return reply.code(400).send({ error: "invalid body" });
  const traceId = randomUUID();
  const verdict = await extractTriageVerdict(
    (p) => gw.callModel(
      { system: "You extract structured JSON. Output JSON only.", user: p },
      { traceId, component: "gateway", promptVersion: "triage-extract@1.0.0" },
    ).then((r) => r.text),
    body.data.alert,
  );
  return reply.send({ verdict, traceId });
});
```

### The Verification

```bash
curl -s localhost:8080/api/triage -H 'content-type: application/json' -d '{
  "alert": "pg-gateway p99 latency 4.8s for 12 min; 340 failed auths; on-call acknowledged; customer impact possible."
}' | jq .
#   Expected: {"verdict":{"severity":"high","summary":"...","confidence":0.8x,
#             "needs_human":true,...},"traceId":"..."}
# Fault injection (no key needed) - the three failure patterns:
npx tsx - <<'EOF'
import { extractTriageVerdict } from "./src/structure/extract.js";
const fenceArtist = async () => "```json\n{\"severity\":\"high\",\"summary\":\"latency spike on gateway\",\"recommended_action\":\"check auth failures and page on-call\",\"confidence\":0.8,\"needs_human\":true}\n```";
console.log((await extractTriageVerdict(fenceArtist, "x")).severity);  // "high" - fences stripped
const improviser = async () => "{\"severity\":\"EXTREME\",\"summary\":\"this is very bad indeed\",\"recommended_action\":\"do something quickly please\",\"confidence\":1,\"needs_human\":true}";
try { await extractTriageVerdict(improviser, "x"); } catch (e) { console.log("loud:", (e as Error).message.slice(0, 60)); }
EOF
```

---

## Step 3.2 — The Tool Registry: Declaring Least Privilege

### The Target
`apps/core/src/agent/tools.ts` - four triage tools, JSON Schema parameters, `readOnly` metadata, boundary-validated `execute`.

### The Concept
A tool executes with **your system's authority**, and the model decides when to call it based on text that may be hostile. So the registry encodes safety as *metadata your runtime can enforce*, not as instructions a prompt politely requests: `readOnly` flags, JSON Schema parameters with `additionalProperties: false`, and argument re-validation inside `execute` (the args came from a model reading untrusted text). The most powerful guarantee is **absence**: the agent runtime receives only the tools for its mode, so the payroll system's tools are not "forbidden" - they do not exist in the array.

### The Implementation

**`apps/core/src/agent/tools.ts`**

```typescript
// apps/core/src/agent/tools.ts
export interface ToolDef {
  name: string;
  description: string;             // the model reads this - be precise
  parameters: object;              // JSON Schema
  readOnly: boolean;               // enforced by the runtime (Part 6)
  execute: (args: unknown) => Promise<string>;
}

// ---- staging implementations; Part 4 swaps search_runbooks to pgvector ----

export const searchRunbooks: ToolDef = {
  name: "search_runbooks",
  description: "Search Merlion Pay ops runbooks. Returns chunk ids, titles, and text excerpts.",
  parameters: {
    type: "object",
    properties: {
      query: { type: "string", description: "what to look for" },
      max_results: { type: "integer", minimum: 1, maximum: 5, description: "default 3" },
    },
    required: ["query"],
    additionalProperties: false,
  },
  readOnly: true,
  execute: async (args) => {
    const a = args as { query?: unknown; max_results?: unknown };
    if (typeof a.query !== "string" || a.query.length === 0) {
      return "ERROR: query must be a non-empty string";
    }
    const k = typeof a.max_results === "number" ? Math.min(5, Math.max(1, a.max_results)) : 3;
    const hits = await Promise.resolve(sampleSearch(a.query, k));  // Part 4: real retrieval
    return JSON.stringify(hits);
  },
};

export const getAlert: ToolDef = {
  name: "get_alert",
  description: "Fetch one alert by id from the staging alert store.",
  parameters: {
    type: "object",
    properties: { alert_id: { type: "string", pattern: "^AL-[0-9]{4}$" } },
    required: ["alert_id"],
    additionalProperties: false,
  },
  readOnly: true,
  execute: async (args) => {
    const a = args as { alert_id?: unknown };
    if (typeof a.alert_id !== "string" || !/^AL-[0-9]{4}$/.test(a.alert_id)) {
      return "ERROR: alert_id must match AL-NNNN";
    }
    return JSON.stringify({
      alert_id: a.alert_id,
      status: "open",
      summary: "sample alert: webhook signature mismatch on two merchants",
      severity: "medium",
    });   // sample data
  },
};

export const listTickets: ToolDef = {
  name: "list_tickets",
  description: "List open tickets, optionally filtered by alert id.",
  parameters: {
    type: "object",
    properties: { alert_id: { type: "string", pattern: "^AL-[0-9]{4}$" } },
    required: [],
    additionalProperties: false,
  },
  readOnly: true,
  execute: async () => JSON.stringify([]),   // sample: empty queue
};

export const createTicket: ToolDef = {
  name: "create_ticket",
  description: "Open a new ops ticket. Requires human confirmation (enforced by the runtime).",
  parameters: {
    type: "object",
    properties: {
      title: { type: "string", minLength: 8, maxLength: 120 },
      body: { type: "string", minLength: 20, maxLength: 2_000 },
      priority: { type: "string", enum: ["low", "medium", "high", "critical"] },
    },
    required: ["title", "body", "priority"],
    additionalProperties: false,
  },
  readOnly: false,                       // the ONLY write tool in triage mode
  execute: async (args) => {
    const a = args as { title?: unknown; body?: unknown; priority?: unknown };
    const ok = typeof a.title === "string" && a.title.length >= 8 &&
      typeof a.body === "string" && a.body.length >= 20 &&
      typeof a.priority === "string" &&
      ["low", "medium", "high", "critical"].includes(a.priority);
    if (!ok) return "ERROR: invalid ticket fields";
    return JSON.stringify({ ticket_id: "TCK-1042", created: true });   // sample id
  },
};

function sampleSearch(query: string, k: number): object[] {
  // Deterministic staging corpus so Part 6 traces are reproducible.
  const corpus = [
    { chunk_id: "ir-policy-v3::003", text: "Severity-1 alerts enter triage within 15 minutes." },
    { chunk_id: "fees-v3::001", text: "Fee disputes are logged in the ops console, not the refund queue." },
    { chunk_id: "webhooks-v3::005", text: "ERR-4021 indicates webhook signature mismatch - rotate keys." },
  ];
  return corpus.filter((c) => c.text.toLowerCase().includes(query.toLowerCase())).slice(0, k);
}

export const TRIAGE_TOOLS: ToolDef[] = [searchRunbooks, getAlert, listTickets, createTicket];
```

### The Verification

```bash
npx tsx - <<'EOF'
import { TRIAGE_TOOLS } from "./src/agent/tools.js";
const search = TRIAGE_TOOLS.find((t) => t.name === "search_runbooks")!;
console.log(await search.execute({ query: "ERR-4021" }));          // webhooks chunk
console.log(await search.execute({ query: "" }));                  // ERROR line
const alert = TRIAGE_TOOLS.find((t) => t.name === "get_alert")!;
console.log(await alert.execute({ alert_id: "AB-1" }));            // ERROR: pattern
console.log(await alert.execute({ alert_id: "AL-1042" }));         // sample alert JSON
const write = TRIAGE_TOOLS.find((t) => !t.readOnly);
console.log("write tools in triage mode:", TRIAGE_TOOLS.filter((t) => !t.readOnly).length); // 1
EOF
```

**Troubleshooting:** a tool returning model-provided data unchecked → you skipped boundary validation; the pattern-match errors above are the feature, not the bug.

---

## Deep Dive & Reference

### Schema design reference

| Rule | Rationale |
| --- | --- |
| Enums over free strings | rejects improvisation ("EXTREME") at the boundary |
| Bounds on strings | caps tokens; forces specificity (min length too) |
| `additionalProperties: false` | blocks smuggled fields a downstream system might trust |
| Reject, never coerce | coerced values look right and mean nothing |
| One repair pass | models correct small mistakes; loops hide task-design failures |

### Tool safety checklist (permanent)

- [ ] Every tool: precise description (the model reads it), JSON Schema, `additionalProperties: false`
- [ ] `execute` re-validates every argument (typed guards, not `as`-only casts)
- [ ] Read-only by default; write tools are rare, single-purpose, and named clearly
- [ ] Runtime allow-list per mode (Part 6) - absence over prohibition
- [ ] Write tools render a human confirmation card; trace logs the approver

---

*Next: Part 4 builds the real ingestion pipeline and swaps `search_runbooks` onto pgvector.*

**Status: Completed [Part 2] | Active: [Part 3] | Next: [Part 4]**
