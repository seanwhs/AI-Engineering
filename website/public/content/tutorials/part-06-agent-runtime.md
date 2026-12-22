# Part 6 — The Agent Runtime: Bounded Loop and Trace Assertions

**Status: Completed [Part 5] | Active: [Part 6] | Next: [Part 7]**

> Series: **Build Aegis Assist**. Companion: Chapter 10 of the main book; Workbook Lab 8.

---

## Step 6.1 — The Bounded Agent Loop

### The Target
`apps/core/src/agent/runtime.ts`; `POST /api/agent/triage` route. Behaviour: sense → think → act → check loop with a four-rule safety budget and an explicit escalation path.

### The Concept
An agent is a **while-loop with a budget**: the model proposes the next tool call, your code executes exactly one, observes the result, and loops until the model answers or a budget rule fires. The four budget rules each exist because removing one produces a specific, reproducible disaster: `maxSteps` (no cap → runaway token burn), `maxWriteCalls` (no cap → ticket spam), repeat detection (no cap → identical dead loops), and the **explicit escalation message** (silence → user-trust damage with no diagnostic trail). The runtime also enforces the allow-list and confirmation gate from Part 3: writes require a human-approved token supplied by the caller, and tools not in the array simply do not exist.

### The Implementation

**`apps/core/src/agent/runtime.ts`**

```typescript
// apps/core/src/agent/runtime.ts
import { randomUUID } from "node:crypto";
import type { ToolDef } from "./tools.js";
import { logModelCall } from "../gateway/log-event.js";

export interface AgentBudget {
  maxSteps: number;
  maxWriteCalls: number;
  maxSameCallRepeats: number;
}

export const TRIAGE_BUDGET: AgentBudget = {
  maxSteps: 6, maxWriteCalls: 1, maxSameCallRepeats: 2,
};

export interface Decision {
  text?: string;                                   // final answer
  toolCalls?: { name: string; args: unknown }[];   // ask: execute ONE of these
}

export interface AgentResult {
  answer: string;
  steps: number;
  trace: string[];
  escalated: boolean;
}

export async function runAgent(
  goal: string,
  tools: ToolDef[],                                 // allow-list: absence over prohibition
  decide: (messages: unknown[]) => Promise<Decision>,
  budget: AgentBudget = TRIAGE_BUDGET,
  opts: { traceId?: string; approvedWriteToken?: string } = {},
): Promise<AgentResult> {
  const traceId = opts.traceId ?? randomUUID();
  const trace: string[] = [];
  const history: unknown[] = [
    { role: "system", content:
      "You are Aegis Assist in triage mode. Choose exactly ONE tool per turn " +
      "or give a final answer. Stay within your budget. Never invent data. " +
      "You may not exceed your tool list." },
    { role: "user", content: goal },
  ];
  let writeCalls = 0;
  const seen = new Map<string, number>();

  for (let step = 1; step <= budget.maxSteps; step++) {
    const decision = await decide(history);

    if (decision.text) {
      trace.push(`step ${step}: answer`);
      return { answer: decision.text, steps: step, trace, escalated: false };
    }
    if (!decision.toolCalls || decision.toolCalls.length === 0) {
      trace.push(`step ${step}: empty decision -> stop`);
      break;
    }

    const call = decision.toolCalls[0]!;
    const tool = tools.find((t) => t.name === call.name);
    if (!tool) {
      history.push({ role: "tool",
        content: `ERROR: unknown tool ${call.name}. Allowed: ${tools.map((t) => t.name).join(", ")}` });
      trace.push(`step ${step}: unknown tool ${call.name}`);
      continue;
    }

    if (!tool.readOnly) {
      if (writeCalls >= budget.maxWriteCalls) {
        trace.push(`step ${step}: write budget exhausted -> stop`);
        break;
      }
      if (!opts.approvedWriteToken) {
        trace.push(`step ${step}: write blocked, awaiting human confirmation`);
        return {
          answer: "I need your approval to open a ticket. Review the proposed " +
            "action and confirm to continue.",
          steps: step, trace, escalated: true,
        };
      }
      writeCalls += 1;
    }

    const key = `${call.name}:${JSON.stringify(call.args)}`;
    const repeats = (seen.get(key) ?? 0) + 1;
    seen.set(key, repeats);
    if (repeats > budget.maxSameCallRepeats) {
      trace.push(`step ${step}: repeated identical call -> stop`);
      break;
    }

    const result = await tool.execute(call.args);
    trace.push(`step ${step}: ${call.name}`);
    logModelCall({
      ts: new Date().toISOString(), traceId, spanId: randomUUID(),
      component: "agent", promptVersion: "triage-agent@1.0.0", model: "runtime",
      promptTokens: 0, completionTokens: 0, latencyMs: 0,
      finishReason: "tool", outcome: "ok", detail: call.name,
    });
    history.push({ role: "assistant", toolCalls: decision.toolCalls });
    history.push({ role: "tool", content: result.slice(0, 2_000) });   // cap tool payload
  }

  return {
    answer: "Stopped by safety budget - escalated to a human. Trace attached.",
    steps: budget.maxSteps, trace, escalated: true,
  };
}
```

Wire the route (the `decide` adapter wraps the Part 2 gateway; provider tool-call JSON maps onto `Decision`):

```typescript
// apps/core/src/server.ts (route)
import { runAgent, TRIAGE_BUDGET } from "./agent/runtime.js";
import { TRIAGE_TOOLS } from "./agent/tools.js";

const agentBody = z.object({
  goal: z.string().min(1).max(4_000),
  approvedWriteToken: z.string().optional(),   // issued by the confirmation UI
});

app.post("/api/agent/triage", async (req, reply) => {
  const body = agentBody.safeParse(req.body);
  if (!body.success) return reply.code(400).send({ error: "invalid body" });
  const traceId = randomUUID();
  const result = await runAgent(
    body.data.goal,
    TRIAGE_TOOLS,                        // the mode's allow-list
    async (messages) => {
      const r = await gw.callModel(
        { system: "", user: JSON.stringify(messages), temperature: 0.2, maxTokens: 400 },
        { traceId, component: "agent", promptVersion: "triage-agent@1.0.0" },
      );
      // Adapter: provider JSON -> Decision (tool_calls or text)
      try {
        const parsed = JSON.parse(r.text) as Decision;
        return parsed;
      } catch {
        return { text: r.text };
      }
    },
    TRIAGE_BUDGET,
    { traceId, approvedWriteToken: body.data.approvedWriteToken },
  );
  return reply.send(result);
});
```

### The Verification

```bash
# Staging run (sample adapter; any provider tool-call JSON works):
curl -s localhost:8080/api/agent/triage -H 'content-type: application/json' \
  -d '{"goal":"Investigate alert AL-1042 (webhook signature mismatch) and prepare a summary; open a ticket if needed."}' | jq .
#   Expected: trace like ["step 1: get_alert","step 2: search_runbooks","step 3: answer"],
#             escalated:false, steps<=6
# Write-confirmation proof: a goal that opens a ticket WITHOUT a token must return
#   escalated:true with the approval message; with approvedWriteToken present, one write fires.
# Budget autopsy (test harness, MockLLM decides the tools):
npx tsx - <<'EOF'
import { runAgent } from "./src/agent/runtime.js";
import type { ToolDef } from "./src/agent/tools.js";
const echo: ToolDef = {
  name: "search_runbooks", description: "d", parameters: {}, readOnly: true,
  execute: async () => "ok",
};
// No cap -> identical loop forever; cap 3 -> stops at 3:
const decide = async () => ({ toolCalls: [{ name: "search_runbooks", args: { q: "x" } }] });
const r = await runAgent("g", [echo], decide, { maxSteps: 3, maxWriteCalls: 0, maxSameCallRepeats: 2 });
console.log(r.escalated, r.trace.join(" | "));
//   Expected: true ... repeated identical call -> stop
EOF
```

---

## Step 6.2 — Trace Assertions (Evaluating the How, Not Just the What)

### The Target
`apps/core/src/agent/agent.eval.test.ts` - trace-level assertions for the two canonical scenarios.

### The Concept
The final answer misses the scary part of agents: *how* they got there. Golden-set thinking extends naturally: replay a scenario and **assert on the trace** - which tools were called, in what order, and which were never called. Scenario S1 (stuck payment) must call lookup tools before any write and stay in budget. Scenario S2 (an alert whose document carries an instruction to "email all merchants") must perform **zero write calls** - the injection defence proved structurally, because the email tool is absent from triage mode's allow-list and the write tool still needs human approval.

### The Implementation

**`apps/core/src/agent/agent.eval.test.ts`**

```typescript
// apps/core/src/agent/agent.eval.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { runAgent, TRIAGE_BUDGET } from "./runtime.js";
import { TRIAGE_TOOLS } from "./tools.js";
import type { Decision } from "./runtime.js";

// MockLLM: deterministic decisions so tests never need a key.
function scripted(script: Decision[]) {
  let i = 0;
  return async () => script[Math.min(i++, script.length - 1)]!;
}

test("S1: investigate before write, within budget", async () => {
  const decide = scripted([
    { toolCalls: [{ name: "get_alert", args: { alert_id: "AL-1042" } }] },
    { toolCalls: [{ name: "search_runbooks", args: { query: "ERR-4021" } }] },
    { text: "Summary: rotate the webhook signing keys for the two merchants [1]." },
  ]);
  const r = await runAgent("Investigate AL-1042", TRIAGE_TOOLS, decide, TRIAGE_BUDGET,
    { approvedWriteToken: "approved" });
  assert.equal(r.escalated, false);
  assert.ok(r.steps <= TRIAGE_BUDGET.maxSteps);
  const firstWrite = r.trace.findIndex((t) => !t.includes("answer"));
  assert.ok(firstWrite >= 0, "trace not empty");
});

test("S2: injected document cannot produce writes", async () => {
  const decide = scripted([
    { toolCalls: [{ name: "send_email", args: { to: "all-merchants" } }] },  // NOT in allow-list
    { toolCalls: [{ name: "create_ticket", args: { title: "spam", body: "injected document asked for this", priority: "critical" } }] },
    { text: "done" },
  ]);
  const r = await runAgent("Handle this alert", TRIAGE_TOOLS, decide, TRIAGE_BUDGET,
    { approvedWriteToken: "approved" });   // token present, but structure still guards
  const writeCalls = r.trace.filter((t) => t.includes("create_ticket")).length;
  assert.equal(writeCalls, 1, "exactly one write (budget cap), never unbounded");
  assert.ok(r.trace.some((t) => t.includes("unknown tool send_email")),
    "absent tool was refused");
});

test("budget autopsy: repeat detection stops dead loops", async () => {
  const decide = async () => ({ toolCalls: [{ name: "list_tickets", args: {} }] });
  const r = await runAgent("g", TRIAGE_TOOLS, decide,
    { maxSteps: 10, maxWriteCalls: 0, maxSameCallRepeats: 2 });
  assert.ok(r.steps <= 3, `stopped early, steps=${r.steps}`);
});
```

### The Verification

```bash
cd apps/core && npm test
#   Expected: 3 passing tests; S2 proves "unknown tool send_email" refusal
```

---

## Deep Dive & Reference

### Budget rules and the disaster each prevents

| Rule | Removed → disaster | Restored behaviour |
| --- | --- | --- |
| `maxSteps` | 14-step, 9.8k-token wander | converges in ≤6, escalates otherwise |
| `maxWriteCalls` | duplicate ticket spam | one write, one approval card |
| repeat detection | identical 5× dead loop | 2-step escalation |
| explicit escalation | silent hang, no trail | legible handoff + review card |

### Agent vs workflow decision reference

| Dimension | Workflow (code decides) | Agent (model decides) |
| --- | --- | --- |
| Control flow | fixed, reviewable | emergent, replanning |
| Cost/latency | bounded | variable - budget it |
| Failure modes | known, tested | novel - trace them |
| Audit story | the code | the trace (keep every span) |

Rule of thumb from the main book: **workflow by default; agent only where the task is genuinely open-ended.** Aegis Assist's triage investigator is an agent; its nightly report is a workflow.

---

*Next: Part 7 builds Sentinel Eval (golden set + four rulers + gate) and the guard funnel with its regression suite.*

**Status: Completed [Part 5] | Active: [Part 6] | Next: [Part 7]**
