---
name: Login is an access gate over a single-owner app
description: How the login provider is layered as a gate over a single-owner app instead of a multi-user system, and which provider is active
---

# The login is an access gate, not a user system

This app is single-user: ALL data lives under one shared owner account ("jmk").
Login only controls WHO may enter — it does not create per-visitor identities or rows.

**Active provider (durable):** **Clerk** (`@clerk/clerk-react` on the frontend,
`@clerk/backend` on the server). The user explicitly wanted a clean Google login "like
their other Clerk app" — Clerk's hosted sign-in provides Google without ever touching the
Google Cloud Console, which sidesteps the recurring Google OAuth 403.
**Why not the alternatives:** raw `passport-google-oauth20` kept hitting Google-console
403 (access_denied) config pain; Replit Auth wraps Google behind a "secured by Replit"
screen the user rejected.

**Bridge pattern (smallest blast radius — keep this shape):**
- Frontend wraps the app in `ClerkProvider` (needs `VITE_CLERK_PUBLISHABLE_KEY`). The
  login screen renders Clerk's `<SignIn routing="hash" />`.
- The existing backend gate is unchanged: every `/api` route still checks
  `req.session.userId`, and `GET /api/user` still reports auth from it.
- To connect the two worlds: once Clerk reports signed-in, the frontend `getToken()` and
  POSTs it to `POST /api/auth/clerk`; the server `verifyToken(token,{secretKey})`
  (`CLERK_SECRET_KEY`), optional `CLERK_ALLOWED_EMAILS` allow-list, regenerates the session
  (fixation defense), binds `session.userId` to the owner, returns ok. Frontend then
  invalidates `/api/user` and the gate unlocks.
- Logout: client calls `GET /api/logout` (destroys express session) THEN Clerk `signOut()`,
  else the Gate immediately re-bridges from the still-live Clerk session.

**Required secrets:** `VITE_CLERK_PUBLISHABLE_KEY` (frontend) + `CLERK_SECRET_KEY` (backend),
from the user's Clerk dashboard. Without the publishable key, `main.tsx` renders a
"Configuration needed" notice instead of crashing.

**Note:** `server/replitAuth.ts` is kept ONLY for `getSession()` (imported by `index.ts`).
`server/google-auth.ts` and the Replit `setupAuth` were removed.
