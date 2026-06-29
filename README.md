# 🧠 ZHI FICTION CONVERTER

### [https://ezstory.uk](https://ezstory.uk)

**Multi-Model AI Platform for Bi-Directional Literary Transformation, Long-Form Generation, and Persistent Project Memory**

---

<p align="center">
  <img src="attached_assets/image_1759985060083.png" alt="Zhi Fiction Converter — main converter with four text boxes and model selector" width="100%">
</p>

<table>
  <tr>
    <td width="50%"><img src="attached_assets/image_1782726472703.png" alt="Dark-mode interface with Workspace, Diagnostic, and Novel Generator navigation plus the AI chat interface" width="100%"></td>
    <td width="50%"><img src="attached_assets/image_1760243424355.png" alt="Fiction → Non-fiction academic essay output" width="100%"></td>
  </tr>
  <tr>
    <td width="50%"><img src="attached_assets/image_1760815633925.png" alt="Generated narrative dialogue output" width="100%"></td>
    <td width="50%"><img src="attached_assets/EZ_STORY_1782674868218.png" alt="Configured secrets and AI model API keys" width="100%"></td>
  </tr>
</table>

---

## 🧩 Overview

ZHI FICTION CONVERTER is a multi-model AI platform for serious literary work — turning non-fiction into fiction, fiction into non-fiction, generating coherent long-form novels, and maintaining persistent project memory across hundreds of writing sessions. It plugs into **five** top-tier LLMs and lets users route any task to the model best suited for it — creative narrative, analytical prose, fast drafting, research-grounded writing, or uncensored mature literary content.

Unlike consumer chatbots that produce generic, hedged, watered-down output, ZHI FICTION CONVERTER is built around a strict operating principle: the user's instructions are sacred. If you say "match this style sample exactly," it matches it. If you say "preserve every fact in the source," every fact survives. If you say "write a 50,000-word novel about this character," it writes a 50,000-word novel about that character. No padding, no preamble, no editorializing.

## 👥 Who It's For

- **Novelists, screenwriters, and fiction authors** — need to draft long-form narratives in a chosen literary voice while keeping plot, character, and worldbuilding consistent across months of work
- **Academics, philosophers, and essayists** — need to convert narrative or fictional material into rigorous non-fiction analysis, or vice versa, without losing argumentative spine
- **Journalists and non-fiction writers** — need to dramatize factual reporting into narrative prose while preserving every verifiable claim
- **Graduate students and dissertation writers** — need a writing partner that remembers every decision, every source, every argument across an 18-month project
- **Anyone** — who has ever asked an AI to "remember what we decided last week" and gotten a blank stare

## ⚙️ Core Capabilities

- **Bi-Directional Literary Conversion** — Two mirrored converters: Non-fiction → Fiction transforms factual content into narrative prose with 15 classic literary style presets (Mary Shelley, Twain, Poe, Dickens, Conan Doyle, and more). Fiction → Non-fiction transforms narrative into rigorous academic essays with 14 philosophical and analytical style presets (Orwell, Woolf, Dostoevsky, Nietzsche, plus academic modes for epistemology, metaphysics, modal logic, philosophy of science, cognitive science).

- **Five AI Models, One Workflow** — Pick the right model for the task from a single interface:
  | Model | Engine | Best For |
  | --- | --- | --- |
  | **Zhi 1** | OpenAI GPT-5 | Creative power |
  | **Zhi 2** | Anthropic Claude Sonnet 4 | Analytical precision *(default)* |
  | **Zhi 3** | DeepSeek | Fast, efficient drafting |
  | **Zhi 4** | Perplexity | Research-grounded writing |
  | **Zhi 5** | Venice (uncensored) | Adult / mature literary content |

- **Google Sign-In + Email/Password** — Portable, standalone Google OAuth (passport-google-oauth20) that does **not** depend on the host platform, so login works identically on Replit, Render, or any custom domain. Email/password registration is also available. Sessions are server-side via `req.session.userId`.

- **Zhi Workspace — Persistent Project Memory** — Long-term memory system for serious writing projects. Create persistent projects (novels, dissertations, books) with multiple chat sessions inside each. The AI remembers every decision, fact, character, and open question across every session via a per-project Tractatus Tree.

- **Tractatus Tree Memory Engine** — Wittgenstein-numbered tagged outline (1.0, 1.1, 1.2.1...) of project knowledge, automatically distilled from every chat exchange. Eight semantic tags classify each node: DECISION, ASSERTS, REJECTS, OPEN, RESOLVED, DOCUMENT, QUESTION, ASSUMES. View the entire memory tree color-coded by tag at any time.

- **Recursive Tiered Compression** — When a project's memory exceeds 200 nodes, older content is automatically summarized into a hidden tier-2 project, the live tree is trimmed to the 30 newest nodes, and the cycle repeats up to five tiers deep. Projects can run for years without losing context or hitting model limits.

- **Cross-Session Recall** — Starting a new chat in an existing project automatically loads the full Tractatus tree plus excerpts from sibling chats, so the AI picks up exactly where the project left off — even across months of intermittent work.

- **Cross-Chunk Coherence (CC) for Long Documents** — Toggle "Long-document coherence mode" on either converter and a 3-pass pipeline (skeleton extraction → constrained per-chunk processing → global stitch) takes over. The skeleton (thesis, outline, key terms with definitions, commitment ledger, entities) is extracted first and injected into every chunk so terminology cannot drift and commitments cannot be contradicted. Length is parsed from your instructions ("approximately 5,000 words", "at least 10,000", "expand", "compress", etc.) and enforced per chunk with retry-on-miss. The final stitch pass surfaces real cross-chunk conflicts and a repair plan. All intermediate state lives in Neon — jobs are resumable.

- **Streaming Rewrite Loop** — Iteratively refine any output by feeding it back through the model with new instructions. Real-time streaming with no buffering delays.

- **AI Chat Assistant** — Free-form conversational interface backed by any of the five models, with one-click content transfer between chat and converter input boxes.

- **File Workflow** — Upload TXT, PDF, or Word documents (.doc, .docx) directly. Download finished work as TXT, PDF, or DOCX. One-click copy to clipboard on every text box.

- **Anti-Sycophancy Prompting** — System prompts explicitly forbid the model from softening bad news, padding output with editorializing, or spinning defeats as opportunities. The model says what it means.

- **GPTZero AI-Text Detection** — Built-in integration with the GPTZero API to score generated (or any) text for AI authorship. Activated by setting `GPTZERO_API_KEY`; surfaced inside the Quality-Control diagnostic.

- **Dark/Light Mode, Responsive Design** — Full theme support with persistence. Works on desktop, tablet, and mobile.

## 🩺 Three-Suite System Diagnostic

The one-click `/diagnostic` page runs live, streaming health checks. Each suite emits pass / warn / fail results with timings as they complete:

1. **System Check** — Environment secrets, database connectivity, required tables, storage CRUD round-trip, a stream ping to every AI model, and the end-to-end Workspace memory pipeline.
2. **Synthetic User** — Drives the real product exactly as a user would: fictionalize a sample, rewrite the output, defictionalize a fiction sample into an essay, and send a chat message — verifying the whole stack end-to-end with live AI calls.
3. **Quality Control** — Generates a fictionalization, then has OpenAI act as a strict judge verifying the output is legitimate and faithful (with a negative-control test that must reject known-bad output), plus GPTZero AI-text detection.

## 🚀 What Makes It Different

- **It actually follows instructions** — The system's job is to do exactly what you said, no more, no less. If you say "preserve every fact," every fact survives. If you say "match this style sample," it matches it.
- **It has real long-term memory** — Most AI tools forget the moment a session ends. Zhi Workspace remembers every decision, fact, and open question forever, across hundreds of sessions, via the Tractatus tree.
- **It compresses memory recursively** — When projects grow past 200 memory nodes, older content auto-summarizes into higher tiers up to 5 levels deep. Projects can run for years without ever losing context.
- **It works in both directions** — Most fiction tools only generate fiction. Zhi handles fiction → non-fiction (essay generation) and non-fiction → fiction (narrative generation) with equal rigor and dedicated style presets for each direction.
- **Five LLMs, one workflow** — Pick the model best suited for each task — creative, analytical, fast, research-grounded, or uncensored — without leaving the interface.
- **It's portable** — Standalone session auth and Google OAuth, an external Neon Postgres database, and relative OAuth callbacks mean the exact same codebase runs on Replit, Render, or any custom domain with no edits.
- **It strips the markdown** — All AI output is automatically cleaned of markdown formatting (headers, bold, italic) so you get clean readable prose ready to paste into a manuscript.
- **It streams in real time** — All models stream output instantly with compression bypass on SSE routes. No buffering, no waiting for the full response.
- **It runs without sycophancy** — The system prompt explicitly forbids hedged, watered-down, or padded responses. The model gives you the answer, not a softened summary of the answer.
- **It survives disconnects** — Chat messages persist immediately on send. If your connection drops mid-stream, whatever the model produced is saved and waiting when you return.
- **It serializes memory updates** — Concurrent updates to the same project's memory are locked at the application level so two simultaneous chats can never overwrite each other's nodes.

## 🛠️ Tech Stack

**Frontend:** React + TypeScript · Tailwind CSS + shadcn/ui · TanStack Query · Wouter · Vite
**Backend:** Express.js · PostgreSQL (Neon) · Drizzle ORM · session auth (connect-pg-simple) · passport-google-oauth20 · Stripe · Multer · pdf-parse / mammoth · jsPDF / docx · Zod
**AI:** OpenAI (GPT-5) · Anthropic (Claude Sonnet 4) · DeepSeek · Perplexity · Venice · GPTZero

## 🔑 Environment Variables

```bash
# AI Models
OPENAI_API_KEY=...
ANTHROPIC_API_KEY=...
PERPLEXITY_API_KEY=...
DEEPSEEK_API_KEY=...
VENICE_API_KEY=...
VENICE_MODEL=venice-uncensored        # optional override

# AI-text detection (optional — enables GPTZero in Quality Control)
GPTZERO_API_KEY=...

# Google login (optional — enables "Continue with Google")
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...

# Payments
STRIPE_SECRET_KEY=...
VITE_STRIPE_PUBLIC_KEY=...
STRIPE_WEBHOOK_SECRET=...              # development
STRIPE_WEBHOOK_SECRET_EZSTORY=...     # production

# Platform (external Neon + session)
DATABASE_URL=...
SESSION_SECRET=...
```

> Every optional integration **fails gracefully**: if `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` are absent, the Google routes simply aren't registered; if `GPTZERO_API_KEY` is absent, the AI-detection check reports a clear "skipped" warning instead of erroring.

## ▶️ Running Locally

```bash
npm install
npm run db:push     # sync Drizzle schema to the Neon database
npm run dev         # Express API + Vite client on port 5000
```

See **[BLUEPRINT.md](BLUEPRINT.md)** for the full architecture, data flow, and module map.
