# 🏗️ ZHI FICTION CONVERTER — BLUEPRINT

Architecture, data flow, and module map for the platform. For the product-facing feature tour, see **[README.md](README.md)**.

---

## 1. System Shape

```
┌──────────────────────────────────────────────────────────────────┐
│                          Browser (SPA)                            │
│   React + TS · Tailwind/shadcn · TanStack Query · Wouter          │
│   Pages: Home (NF→F) · FictionToNonfiction (F→NF) · Workspace     │
│          · NovelGenerator · Diagnostic · Checkout                 │
└───────────────┬──────────────────────────────────────────────────┘
                │  HTTP + Server-Sent Events (SSE)
┌───────────────▼──────────────────────────────────────────────────┐
│                       Express server (Node)                       │
│  routes.ts  ·  session auth  ·  google-auth.ts  ·  diagnostics.ts │
│  ai-services.ts (5 models)  ·  coherence-engine.ts  ·  gptzero.ts │
│  storage.ts (IStorage)                                            │
└───────────────┬──────────────────────────────────────────────────┘
                │  Drizzle ORM
┌───────────────▼──────────────────────────────────────────────────┐
│                  PostgreSQL — external Neon                       │
│  users · sessions · projects · chats · tractatus nodes           │
│  coherence_jobs · coherence_chunks                               │
└──────────────────────────────────────────────────────────────────┘
                │
        External AI APIs: OpenAI · Anthropic · DeepSeek
                · Perplexity · Venice · GPTZero
```

Frontend and backend are served on a **single port (5000)** by Vite (dev) / static serving (prod). No cross-origin proxy.

## 2. Request / Streaming Model

- **Standard JSON** for CRUD (auth, projects, chats, file upload/download, payments).
- **Server-Sent Events (SSE)** for every long-running AI task: `fictionalize`, `defictionalize`, `rewrite`, `chat`, `coherence/run`, and all three `diagnostics/*` suites.
- Compression middleware is **bypassed on SSE routes** so tokens flush immediately with no buffering.
- The client reads SSE with `fetch` + `ReadableStream` reader, parsing `data:` lines incrementally.

## 3. Authentication (Portable by Design)

Auth is intentionally **host-agnostic** so the same code runs on Replit, Render, or any custom domain.

- **Session source of truth:** `req.session.userId` (server-side sessions via `connect-pg-simple`, signed with `SESSION_SECRET`).
- **Email / password:** registration + login routes hash and verify credentials, then set `req.session.userId`.
- **Google OAuth** (`server/google-auth.ts`):
  - Uses `passport-google-oauth20` for the handshake **only** (`session: false`); passport does not own the session.
  - `callbackURL: "/api/auth/google/callback"` is **relative** with `proxy: true`, so passport resolves it against the incoming request host — no per-domain config.
  - Strategy verify callback does **find-or-create**: look up by `googleId`, fall back to `email`, otherwise create a user; links Google to a pre-existing password account when emails match.
  - On callback success it sets `req.session.userId` and redirects to `/`.
  - If `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` are missing, routes are **not registered** and a notice is logged — the app still boots.
- **Protected endpoints** (converters, rewrite, chat, coherence) require a valid session; payment gating is layered on top via credits.

## 4. AI Layer — `server/ai-services.ts`

- `AIModel` union: `zhi1 | zhi2 | zhi3 | zhi4 | zhi5`, validated by `aiModelSchema`.
- `callAIStream(model, prompt)` — central streaming dispatcher with **cross-model fallback** if a provider errors mid-call.
  - Zhi 1 → OpenAI `gpt-5` (chat.completions, `max_completion_tokens`).
  - Zhi 2 → Anthropic `claude-sonnet-4-5-20250929` (native streaming) — **default**.
  - Zhi 3 → DeepSeek (native streaming).
  - Zhi 4 → Perplexity (native streaming).
  - Zhi 5 → Venice OpenAI-compatible API (`venice-uncensored`, `venice_parameters.include_venice_system_prompt:false`) for mature literary content.
- Task generators wrap `callAIStream` with purpose-built prompts: `fictionalizeStream`, `defictionalizeStream`, `rewriteOutputStream`, chat.
- `openAIComplete(prompt, {maxTokens})` — one-shot, non-streaming GPT-5 completion used by the Quality-Control judge.
- `stripMarkdown()` removes headers/bold/italic from all output for clean manuscript-ready prose.

> **GPT-5 token budgeting:** GPT-5 spends `max_completion_tokens` on hidden reasoning before visible output. One-shot calls (e.g. the QC judge) must request a generous budget (thousands, not hundreds) or the visible content comes back empty.

## 5. Cross-Chunk Coherence — `server/coherence-engine.ts`

A 3-pass pipeline for long inputs, all state persisted in `coherence_jobs` + `coherence_chunks` (resumable):

1. **Skeleton extraction** — one pass produces a structured sentinel document: thesis, outline points, key terms + definitions, a commitment ledger, and named entities.
2. **Constrained per-chunk processing** — a paragraph-respecting chunker (~500 words/chunk) processes each chunk with the skeleton injected as constraints (key terms + commitments), so terminology can't drift and commitments can't be contradicted. Length mode (`heavy_compression` … `heavy_expansion`) is parsed from the user's instructions and enforced with **retry-on-length-miss**.
3. **Global stitch** — a final pass assembles chunks, detects real cross-chunk conflicts, and emits a repair report.

SSE endpoint `POST /api/coherence/run` streams `phase` / `progress` / `chunk_done` / `skeleton` / `stitch` / `complete` events. `GET /api/coherence/jobs/:id` returns the full job + chunks for resume.

## 6. Diagnostics — `server/diagnostics.ts`

A generic `runChecks(checks)` runner streams each check's `check_start` → result (`pass | warn | fail`) with timing, plus a final summary. Three suites are built on it:

| Suite | Endpoint | Builder | What it proves |
| --- | --- | --- | --- |
| **System Check** | `/api/diagnostics/run` | `buildChecks` | Secrets, DB connectivity, required tables, storage CRUD, a stream ping per model, end-to-end memory write |
| **Synthetic User** | `/api/diagnostics/synthetic` | `buildSyntheticChecks` | Real fictionalize → rewrite → defictionalize → chat, exactly as a user would drive it |
| **Quality Control** | `/api/diagnostics/quality` | `buildQualityChecks` | Generate output → OpenAI `judge()` verifies legitimacy (JSON verdict) + a negative-control that must reject garbage + GPTZero detection |

`judge(task, source, output)` calls `openAIComplete` and parses a `{legitimate, score, reason}` JSON verdict. `streamDiagnostic()` in `routes.ts` is a small factory that wires each suite's generator to an SSE response.

## 7. GPTZero — `server/gptzero.ts`

`detectAIText(text)` POSTs to `https://api.gptzero.me/v2/predict/text` with an `x-api-key` header. Gated entirely on `GPTZERO_API_KEY`; when the key is absent it returns a clear "skipped" signal so the Quality-Control suite warns instead of failing.

## 8. Data Model (Drizzle — `shared/schema.ts`)

- **users** — `id`, `username` (unique), `password` (nullable, for OAuth-only accounts), `email`, `googleId`, per-model credit counters, `stripeCustomerId`.
- **sessions** — session store table for `connect-pg-simple`.
- **projects / chats / tractatus nodes** — Zhi Workspace persistent memory (Tractatus tree with Wittgenstein numbering + 8 semantic tags; recursive tiered compression past 200 nodes).
- **coherence_jobs / coherence_chunks** — resumable long-document pipeline state.

Each model has its insert schema (`createInsertSchema` + `.omit`), insert type (`z.infer`), and select type (`$inferSelect`). `storage.ts` exposes `IStorage` (incl. `getUserByEmail`, `getUserByGoogleId`, `updateUser`) and routes stay thin over it.

## 9. Storage Layer — `server/storage.ts`

All persistence goes through the `IStorage` interface (no direct DB access in routes). Implementation uses Drizzle against the external Neon `DATABASE_URL`. Memory updates for a given project are **serialized with an application-level lock** so concurrent chats can't clobber each other's Tractatus nodes.

## 10. Payments

Stripe one-time purchase unlocks credits. Webhooks verify with the **raw body** (parser registered for both `/api/webhook` and `/api/webhook/stripe`); production uses `STRIPE_WEBHOOK_SECRET_EZSTORY`, development falls back to `STRIPE_WEBHOOK_SECRET`.

## 11. Deployment & Portability

- **Database:** external Neon via `DATABASE_URL` — identical in dev and prod; `npm run db:push` syncs schema.
- **Auth callbacks:** relative + `proxy:true` → no host-specific OAuth config.
- **Single port:** API + client on 5000.
- **Graceful degradation:** every optional integration (Google, GPTZero, Venice) no-ops cleanly when its keys are absent.
- Runs unchanged on Replit and on external hosts (e.g. Render → ezstory.uk).

## 12. Module Map

| Path | Responsibility |
| --- | --- |
| `server/index.ts` | Bootstrap: session, middleware, route + Google-auth wiring, Vite |
| `server/routes.ts` | All HTTP/SSE endpoints; `streamDiagnostic` factory |
| `server/ai-services.ts` | 5-model streaming dispatcher + task prompts + `openAIComplete` |
| `server/coherence-engine.ts` | 3-pass long-document coherence pipeline |
| `server/diagnostics.ts` | Generic check runner + 3 diagnostic suites + `judge` |
| `server/gptzero.ts` | GPTZero AI-text detection |
| `server/google-auth.ts` | Portable Google OAuth handshake |
| `server/storage.ts` | `IStorage` + Drizzle/Neon implementation |
| `shared/schema.ts` | Drizzle tables + Zod insert/select types |
| `client/src/pages/*` | Home, FictionToNonfiction, Workspace, NovelGenerator, Diagnostic, Checkout |
| `client/src/components/AuthDialog.tsx` | Login/register + "Continue with Google" |
