---
name: Login is an access gate over a single-owner app
description: Why/how the login provider is layered as a gate over a single-owner app instead of a multi-user system, and which provider is active
---

# The login is an access gate, not a user system

This app is single-user: ALL data lives under one shared owner account ("jmk").
Login only controls WHO may enter — it does not create per-visitor identities or rows.

**Active provider (durable):** direct **Google OAuth** (`passport-google-oauth20`) in
`server/google-auth.ts`, wired via `setupGoogleAuth(app)` in `routes.ts`. Routes:
`GET /api/auth/google`, `GET /api/auth/google/callback`, `GET /api/logout`. The login page
is a single "Continue with Google" button → `/api/auth/google`.
**Why Google (not Replit Auth):** the user explicitly demands a real Google login button.
Replit Auth wraps Google behind a "Log in secured by Replit" screen, which the user rejected.

**How it's wired (smallest blast radius):**
- Session middleware is mounted once at startup; `setupGoogleAuth` adds only `passport.initialize()`.
- The OAuth verify callback persists nothing — it just passes the profile through.
- On callback success: optional email allow-list (`GOOGLE_ALLOWED_EMAILS`, comma-separated;
  unset = any Google account passes), then regenerate session (fixation defense) and bind
  `session.userId` to the shared owner id. The pre-existing `requireAuth` guard + `/api/user`
  keep working unchanged.
- `callbackURL` is computed per-request from `req.protocol`+`req.get('host')` so it works on
  both the dev domain and any deployed/custom domain (with `proxy: true` + trust-proxy set).

**Gotcha — the 403 "access_denied" is a Google Cloud Console config issue, NOT code.** Fixes:
1. OAuth consent screen in "Testing" mode only lets listed Test Users in → add the email as a
   Test User, OR publish the consent screen to Production.
2. Authorized redirect URI must EXACTLY match `https://<domain>/api/auth/google/callback` for
   every domain used (dev preview domain + deployed `.replit.app` + any custom domain).
3. `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` must be clean (watch for a pasted U+00A0); code
   `.trim()`s them defensively.

**Note:** `server/replitAuth.ts` is kept ONLY for `getSession()` (imported by `index.ts`);
`setupAuth` is no longer called.
