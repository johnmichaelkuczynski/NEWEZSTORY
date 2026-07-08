---
name: Auth policy — app stays open-access
description: Login has been added and ripped out repeatedly at the owner's demand. The durable rule: never gate the app; expect the cycle to repeat.
---

**The rule: the app must remain fully open-access.** Every route public; `GET /api/user` always returns the shared owner user `jmk`. No auth gates on /api routes, ever, unless explicitly instructed. (As of later 2026-07-07: canonical Google login is INSTALLED again, as optional decoration — the cycle repeated same-day; a full prior install lives in git history, so restore-from-commit is the fastest reinstall path.)

**Why:** Auth churned repeatedly (Replit Auth → Google OAuth → Clerk → owner's canonical Passport Google OAuth file → ripped out again, July 2026). The owner cycles between "rip out all login" and supplying a canonical `auth.ts` to install VERBATIM. Login, when present, is always OPTIONAL decoration on an open app.

**How to apply:**
- If a canonical `auth.ts` is supplied again: use it verbatim; only domain values and the user-id type (this app uses string UUIDs, not numbers) may change; app-specific glue (capability flags, storage methods) goes in routes.ts/storage.ts, never inside the canonical file. The owner requires a list of every modified line afterward.
- Callback path in that file is `/auth/google/callback` (+ `/api` alias) and must match the owner's Google Cloud Console redirect URIs; creds env priority is GOOGLE_LOGIN_* > GOOGLE_OAUTH_* > GOOGLE_CLIENT_*, with graceful disable when missing.
- Sanity-check any user-pasted secret formats before trusting them (past incidents: wrong values pasted into secret fields twice).

## UPDATE 2026-07-08 — reversed: login now REQUIRED + per-user
Owner explicitly reversed course: app now REQUIRES Google login and isolates data
per account (each Google user gets own books/projects/chats/coherence jobs). The
old "open-access, never gate /api, single owner jmk" stance above is SUPERSEDED.
See auth-per-user-model.md for the current model. Lesson stands: this owner
flip-flops on auth — always follow the CURRENT explicit request over past notes.
