---
name: Replit Auth as single-user access gate
description: Why/how Replit Auth (OIDC) is layered as a gate over a single-owner app instead of as a multi-user system
---

# Replit Auth is an access gate, not a user system

This app is single-user: ALL data lives under one shared owner account ("jmk").
Replit Auth (OIDC) only controls WHO may enter — it does not create per-visitor
identities or rows.

**Decision:** Do NOT adopt the Replit Auth blueprint wholesale.
**Why:** the blueprint ships its own `users`/`sessions` tables and a `storage.upsertUser`
that conflict with this app's pre-existing schema (username/password/credits) and its
already-mounted session middleware. Adopting it would duplicate tables and break the
owner/credits model.

**How it's wired (durable shape):**
- Session middleware is mounted exactly once at app startup; the auth setup adds ONLY
  passport (no second session mount).
- The OIDC `verify` callback persists nothing.
- On successful callback we regenerate the session (fixation defense) and bind it to the
  shared owner id, so the pre-existing `session.userId` guard + user endpoint keep working
  unchanged. This is the smallest-blast-radius integration.

**Gotcha (durable):** passport strategies are keyed per Replit domain, so hitting the login
route from `localhost` has no matching strategy and 500s. Verify the gate via the user
endpoint + a protected route, or through the real preview/deploy domain — not curl-on-localhost.
