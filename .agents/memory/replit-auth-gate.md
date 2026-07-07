---
name: Login access gate history
description: Auth in this app was intentionally removed (July 2026) — do not re-add a login system without explicit user instruction.
---

**Current state (2026-07-07): NO login system.** The user explicitly demanded all login be ripped out ("I have a plan"). The app runs in single-user open-access mode: every route is public, all data belongs to the shared owner user `jmk`, and `GET /api/user` always returns that user. Session middleware was removed entirely.

**Why:** Auth churned three times (Replit Auth → Google OAuth → Clerk) and repeatedly broke — Google OAuth hit console-config 403s, then Clerk failed because the user twice pasted wrong values into secrets (a GitHub PAT into `VITE_CLERK_PUBLISHABLE_KEY`, the literal variable name into `CLERK_SECRET_KEY`). The user then ordered a full rip-out because they have their own plan for auth.

**How to apply:** Do not reintroduce any login, session middleware, or `/api` auth gate unless the user asks. Secrets `CLERK_SECRET_KEY`, `VITE_CLERK_PUBLISHABLE_KEY`, `GOOGLE_CLIENT_ID/SECRET`, `OWNER_PASSWORD` may still exist but are unused. If auth returns someday: the working pattern was frontend token → POST exchange endpoint → regenerate session → bind `session.userId` to owner `jmk`; and always validate secret formats (`pk_`/`sk_` prefixes) before trusting user-pasted keys.
