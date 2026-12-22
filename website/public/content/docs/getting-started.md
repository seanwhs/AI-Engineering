# Getting Started with the Suite

Welcome to the **AI Engineering: From Prompt to Production** learning portal. Everything here
teaches one thing: how to build LLM systems that survive real users - grounded answers, bounded
agents, evaluation gates, and guardrails - using one consistent case study, **Aegis Assist at
Merlion Pay** (all company data is clearly-marked sample data).

## The pieces, and how they fit

1. **Main book** (`books/` in the repo, or the Library page) - thirteen chapters plus appendices.
   Read chapters 1-3 for foundations, 4-10 to build, 11-13 to harden and ship.
2. **Companion workbook** - twelve guided labs matched chapter-by-chapter, with debugging
   clinics, self-assessment rubrics, and complete worked answer keys. Track your lab checklists
   on the **Workbook** page of this portal.
3. **Tutorial series** (`tutorials/`, also readable here) - nine code-first parts that build the
   `aegis-assist` repository from an empty folder to a deployed, evaluated, guarded service.
   TypeScript 5.x on Node.js 22, PostgreSQL + pgvector, a Python 3.12 + FastAPI eval harness,
   Docker Compose, and GitHub Actions.
4. **Aegis Ops 3D** - the React Three Fiber simulation on the **Aegis Ops 3D** page. Route prompt
   packages through the real pipeline stations, toggle defences off to watch failure modes happen,
   and clear the guided challenges.
5. **Your content library** - the **Upload** page lets you add books, docs, comics, videos, and
   stories. Files persist in your browser (IndexedDB); export a JSON manifest to commit back to
   the repo and redeploy.

## Suggested first week

- Day 1: Chapters 1-2, then Part 0 + Part 1 of the tutorials. Boot the service and hit
  `/healthz`.
- Day 2: Chapter 3-4 + Lab 1-2 (first model call, token ledger, prompt drills).
- Day 3: Chapters 5-6 + Lab 3-4 (context budget, structured outputs).
- Day 4: Chapters 7-8 + Lab 5-6 (chunking clinic, vector search).
- Day 5: Chapter 9 + Part 5 + Lab 7 (the full RAG pipeline with the airlock).
- Day 6: Chapters 10-11 + Part 6-7 + Lab 8-9 (agent loop, evaluation gate).
- Day 7: Chapters 12-13 + Part 8 + Lab 10-11 + the Capstone runway. Play Aegis Ops 3D as a
  celebration - you will recognize every station.

## Running the portal locally

```bash
cd website
npm install
npm run dev      # syncs books/tutorials into public/content, then serves on :5173
```

## Running the aegis-assist service

Start with `tutorials/part-00-introduction.md` - the workspace tree, prerequisites, and the
five-command scaffold are all there. Each part ends with copy-pasteable verification commands.
