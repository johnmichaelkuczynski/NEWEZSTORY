---
name: connect-pg-simple index-name collision
description: Why Google login / any session-backed request returned {"message":"relation \"IDX_session_expire\" already exists"} and blanked the app.
---

connect-pg-simple hardcodes its session-table index name as `IDX_session_expire` — it is NOT namespaced by the configured `tableName`. Postgres index names must be unique per schema, so if any *other* table already owns an index called `IDX_session_expire`, the session store's `createTableIfMissing` create-script fails on every boot, its table never gets created, and every session-touching request (i.e. all of them) returns `{"message":"relation \"IDX_session_expire\" already exists"}` instead of the app — looks like a "dead"/blank preview.

**Cause here:** a dead Replit-Auth `sessions` Drizzle table (removed feature) still declared `index("IDX_session_expire")`. It collided with the new Google-login store's `user_sessions` table.

**Why:** the two index names were identical and index names are schema-global.

**How to apply:**
- Durable code fix (applied): in `setupAuth`, set connect-pg-simple `createTableIfMissing: false` and create the session table ourselves with idempotent DDL — `CREATE TABLE IF NOT EXISTS "user_sessions" (...)` + `CREATE INDEX IF NOT EXISTS "IDX_session_expire" ...`. `CREATE INDEX IF NOT EXISTS` skips (no error) if the name is already taken, so startup can never crash-loop on 42P07 again, in any environment/fresh DB.
- **Why this matters over just cleaning the DB:** a one-time DB cleanup does not prevent recurrence. connect-pg-simple's create-script `CREATE INDEX` is NOT guarded with IF NOT EXISTS, so any future state where `user_sessions` is missing but the index name exists will crash again. Own the DDL yourself.
- DB-state note: prod (this app) shares the same Neon `DATABASE_URL` as dev, so cleaning dev cleaned prod too; prod executeSql is read-only, so you can't DROP there directly. With the idempotent code fix in place a stale index no longer blocks boot — just re-publish.
