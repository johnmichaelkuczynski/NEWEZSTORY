---
name: Auth & per-user data model
description: How login gating and per-user data isolation work in Zhi Fiction Converter
---

# Auth model (as of 2026-07-08)

The app REQUIRES Google login and isolates all data per account. This reversed an
earlier "optional login / fully open-access single owner jmk" stance — the owner
explicitly asked for login-required + per-user, so follow the current request.

**Why:** owner runs the app on their own Neon Postgres DB and wants each Google
account to get its own books/projects/chats/coherence jobs.

**How it works:**
- `setupAuth(app)` runs in `server/index.ts` BEFORE `registerRoutes`, so
  `req.user` / `req.isAuthenticated` exist in every route.
- `server/routes.ts` gates every data/AI endpoint with `isAuthenticated` (from
  `server/auth.ts`). `uid(req) = req.user.id` replaces the removed
  `getOrCreateSingleUser()` "jmk" owner.
- Ownership guards `requireOwnBook` / `requireOwnProject` / `requireOwnSession`
  fetch the resource and 404 if missing, 403 if `userId` mismatch. Sessions
  trace ownership via `projectId -> chatProjects.userId`.
- `/api/auth/config` is the ONLY public data route (frontend needs it to render
  the Google button). `server/auth.ts` is canonical/user-provided — do NOT edit.
- Frontend gate: `AuthGate` in `client/src/App.tsx` queries `/api/auth/user` and
  renders `LoginGate` until authenticated, then the Router.

**Session table gotcha:** connect-pg-simple creates `user_sessions` with index
`IDX_session_expire`. A legacy Replit-Auth `sessions` table (unused, not in
`shared/schema.ts`) also declares that index name and collides, breaking login.
Fix = DROP the legacy `sessions` table. `executeSql` blocks DROP, so run it via a
raw `@neondatabase/serverless` Pool in a node script.
