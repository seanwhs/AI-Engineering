# AI Engineering: From Prompt to Production — The Complete Suite

**A two-book suite + a 9-part engineering tutorial series + an interactive learning portal with a 3D simulation game — one cohesive ecosystem, one consistent case study.**

> **Series:** AI Engineering: From Prompt to Production · **Author:** Sean Wong (Enterprise Architect, AI-Native Full-Stack Developer, ACTA-certified Technical Trainer — Singapore) · **Edition:** Draft
>
> **Running case study:** Merlion Pay (a fictional Singapore fintech — sample data) building **Aegis Assist**, an internal AI operations assistant for its Security Operations Centre. The company, numbers, and incidents are illustrative; the engineering patterns are production-grade.

---

## What is in this repository

```text
ai-engineering-from-prompt-to-production/
├── README.md                        ← you are here
├── books/
│   ├── main-book.docx               ← Book 1: 13 chapters + 3 appendices, Draft Edition
│   ├── main-book.pdf                ← rendered for quick reading
│   ├── companion-workbook.docx      ← Book 2: 12 guided labs + complete answer keys
│   └── companion-workbook.pdf
├── tutorials/                       ← 9 standalone markdown parts (part-00 … part-08)
│   ├── part-00-introduction.md
│   ├── part-01-setup-and-architecture.md
│   ├── part-02-prompt-and-chat-core.md
│   ├── part-03-structured-outputs-and-tools.md
│   ├── part-04-ingestion-and-vector-search.md
│   ├── part-05-rag-pipeline.md
│   ├── part-06-agent-runtime.md
│   ├── part-07-evaluation-and-guardrails.md
│   └── part-08-observability-deploy-and-ci.md
├── website/                         ← React 19 + Vite + TypeScript portal (GitHub Pages ready)
│   ├── public/content/              ← seeded catalog: books, docs, comics, stories, manifest.json
│   ├── src/                         ← pages, shadcn-style UI, R3F game, uploader, IndexedDB lib
│   └── scripts/sync-content.mjs     ← copies books/tutorials into public/content
└── .github/workflows/
    └── deploy-pages.yml             ← GitHub Pages deployment (build + deploy)
```

**One ecosystem, one vocabulary.** `aegis-core`, `sentinel-eval`, `Aegis Guard`, `grounded-answer@3.2.0`, chunk IDs like `fees-v3::001`, the four rulers, the airlock, the safety budget — the same names, schemas, and rules appear in the books, the tutorials, the portal's game, and the seeded docs. Read a chapter, run the matching tutorial part, do the matching lab, then fly the runway in 3D.

---

## Quick start

### 1. Read the books

Open `books/main-book.pdf` (or the `.docx` for editing). Each chapter ends with a **Key Concepts** box and a pointer to its lab. The workbook's answer key is at the back — commit to your own answers in ink first.

### 2. Build along with the tutorials

```bash
# Prereqs: Node.js 22 LTS, Python 3.12, Docker, git, an OpenAI-compatible API key
mkdir aegis-assist && cd aegis-assist && git init
# … then start at tutorials/part-00-introduction.md
```

Every part uses the same step format — **The Target → The Concept → The Implementation → The Verification** — and ends with copy-pasteable verification commands and a Deep Dive & Reference section.

### 3. Run the learning portal locally

```bash
cd website
npm install
npm run dev        # syncs books/tutorials into public/content, serves http://localhost:5173
```

### 4. Play Aegis Ops: Production Runway

In the portal: **Aegis Ops 3D**. You are on-call for the pipeline — prompt packages flow along a conveyor through the Guard Gate, Retrieval Rack, Answer Booth, Airlock Check, and Eval Tower. Toggle defences off and watch the books' failure modes happen in real time (injections sail through, uncited answers reach users, the eval alarm trips), then restore everything and clear the five guided challenges.

### 5. Deploy the portal to GitHub Pages

The workflow `.github/workflows/deploy-pages.yml` handles everything:

1. Push this repository to GitHub (default branch `main`).
2. Repo **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. The workflow installs, syncs content, builds with the correct `VITE_BASE=/<repo-name>/`, uploads the artifact, and deploys.
4. Your portal goes live at `https://<user>.github.io/<repo-name>/`.

Local rehearsal:

```bash
cd website
npm run build                     # typecheck + sync-content + vite build
VITE_BASE=// npm run preview      # local preview of the built site
```

> Changing the repo name? Nothing to edit: the workflow sets `VITE_BASE` from `github.event.repository.name` automatically. For local builds, `VITE_BASE=/your-repo-name/ npm run build` produces the same layout.

---

## The Upload Workflow (static-host-friendly)

GitHub Pages serves files; it cannot run a database. The portal solves persistence **client-side**:

| Layer | Storage | Survives |
| --- | --- | --- |
| Custom item **files** (books/docs/comics/videos) | Browser **IndexedDB** | Page reloads, offline sessions |
| Custom item **metadata** + lab progress | Browser **localStorage** | Page reloads |
| Shared libraries | **JSON manifest export/import** | Commits + redeploys |

**Workflow A — personal library (zero setup):** open the portal → **Upload** → drag files in → categorize → they appear in the Library instantly and persist in your browser.

**Workflow B — share via the repository:**

1. **Upload** page → **Export manifest** → downloads `manifest.custom.json`.
2. Commit it to `website/public/content/manifest.custom.json`.
3. Push → the Pages workflow redeploys → anyone opening the portal can **Import manifest** to receive your catalog metadata (files stay per-browser by design; for repo-distributed media, commit files under `website/public/content/<type>/` and add entries to `manifest.json` directly).

Seeding new built-in content (maintainers):

```bash
# drop files in place, then update website/public/content/manifest.json
#   books:    website/public/content/books/   (.docx/.pdf — also update books/ at repo root)
#   docs:     website/public/content/docs/    (.md)
#   comics:   website/public/content/comics/  (images / image sets via "images": [...])
#   stories:  website/public/content/stories/ (.md)
#   videos:   manifest entry with "url": "https://…" (YouTube/Vimeo/Loom) or an .mp4 path
```

`website/scripts/sync-content.mjs` (run by `npm run dev/build`) always re-copies the repo-root `books/` and `tutorials/` into `public/content/`, so the deployed site serves the current artifacts.

---

## Tech stack

| Layer | Choices |
| --- | --- |
| Portal | React 19, Vite 6, TypeScript 5, Tailwind CSS 3.4, shadcn/ui-style components (Radix primitives), react-markdown + remark-gfm + rehype-highlight |
| 3D game | React Three Fiber 9 + drei 10 + three |
| Persistence | IndexedDB + localStorage + JSON manifest export/import |
| Tutorial series | TypeScript 5.x on Node.js 22 LTS, Fastify, zod, PostgreSQL 16 + pgvector, Python 3.12 + FastAPI (Sentinel Eval), Docker Compose, GitHub Actions |
| Books | Word (docx-js pipeline), publication-grade layout: covers, TOC, headers/footers, callouts, shaded code panels, tables, custom cartoons and diagrams |

## Repository conventions

- **Draft Edition** labels the books' covers, headers, and footers — the contents are complete.
- **Sample data** (Merlion Pay, Aegis Assist metrics, fixtures) is marked as illustrative everywhere it appears.
- **No placeholders**: every code listing in the books and tutorials is complete and runnable as shown.
- The four-question framework (What / Why / When / How) structures every major concept.

## License & credits

Content © 2026 Sean Wong — written for learners; sample data is fictional. The books' mascot *Pip* and all diagrams were generated for this suite. Foundational papers referenced in Appendix C of the main book are cited by title and authors — search them on your preferred index rather than trusting pasted links.
