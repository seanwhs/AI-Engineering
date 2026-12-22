# The Aegis Assist Blueprint (Quick Reference)

The single page to keep beside you while reading any part of the suite. These names, schemas, and
rules are identical in the books, the tutorial code, and the 3D game.

## System map

```
user ─► Aegis Guard ─► Prompt Registry ─► Grounded Answer ─► airlock ─► user
              │                │                  ▲
              │                ▼                  │
              │            Retrieval ── hybrid + rerank ── pgvector (PostgreSQL 16)
              │                                   │
              └──► Agent Loop (bounded) ──► Tool Registry (least privilege)
                                       │
                            LLM Gateway ──► Model API (OpenAI-compatible)

nightly ─► Sentinel Eval (Python/FastAPI): golden.jsonl ─► four rulers ─► GATE
```

## Naming conventions

| Name | What it is |
| --- | --- |
| `aegis-core` | The TypeScript 5 / Node.js 22 service |
| `sentinel-eval` | The Python 3.12 + FastAPI evaluation harness |
| `Aegis Guard` | The guardrail funnel: validate → redact → scan → sanitize |
| `grounded-answer@X.Y.Z` | Versioned prompt registry IDs (semver, bumped on any change) |
| `<docId>::<NNN>` | Stable chunk IDs - the citation contract |
| `TRIAGE_BUDGET` | Agent safety budget: 6 steps, 1 write, 2 repeats |

## Non-negotiables

1. Config validates at boot or the service does not boot.
2. Every model call emits one structured JSON log event.
3. The airlock rejects un-cited claims before users see them; "I do not know" is a feature.
4. Tools are read-only by default; writes require human confirmation; allow-lists by mode.
5. The eval gate blocks the merge: grounding ≥ 0.90, relevance ≥ 0.85, p95 ≤ 8 s.
6. Prompts are versioned in the registry - never inline strings in code.
7. The same-embedder rule is enforced on the index, not in people's heads.

## The four rulers

| Ruler | Gate |
| --- | --- |
| Grounding | ≥ 0.90 |
| Relevance | ≥ 0.85 |
| Latency p95 | ≤ 8 s |
| Cost | ≤ $0.05 per answer |

Healthy no-answer band: 4-9%. A 0% no-answer rate is a smell, not a triumph.
