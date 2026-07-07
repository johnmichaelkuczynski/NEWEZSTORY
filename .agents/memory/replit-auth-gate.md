---
name: Auth history — optional Google login only
description: Login was ripped out, then re-added as OPTIONAL Google OAuth from a user-supplied canonical auth.ts. Never gate the app.
---

**Current state (2026-07-07): optional Google login installed from the owner's canonical `server/auth.ts`.** The app must remain fully open-access — login is OPTIONAL, every route is public, and `GET /api/user` always returns the shared owner user `jmk`.

**Why:** Auth churned three times (Replit Auth → Google OAuth → Clerk) and repeatedly broke; the owner ordered a full rip-out, then supplied a canonical Passport Google OAuth `auth.ts` (pg sessions + admin visit analytics) to be used VERBATIM — only domain values (ezstoryxyz-1.replit.app) and user-id type (string UUID, not number) may differ. He explicitly requires a list of every modified line after such changes. Past secret incidents: he twice pasted wrong values (a GitHub PAT into `VITE_CLERK_PUBLISHABLE_KEY`, a variable name into `CLERK_SECRET_KEY`) — always sanity-check pasted secret formats.

**How to apply:**
- Never add auth gates to /api routes or session requirements for converter features.
- Never rewrite/replace `server/auth.ts` with another auth system; app-specific glue goes in routes.ts/storage.ts instead (e.g. the `/api/auth/config` capability flag lives in routes.ts because auth.ts may not be touched).
- Google creds env priority: GOOGLE_LOGIN_* > GOOGLE_OAUTH_* > GOOGLE_CLIENT_*; login gracefully disables without them (frontend shows "Google login unavailable").
- Callback path is `/auth/google/callback` (+ `/api/auth/google/callback` alias) — must match the owner's Google Cloud Console redirect URIs.
- Admin analytics (`/api/admin/visits`) restricted to owner email johnmichaelkuczynski@gmail.com.
