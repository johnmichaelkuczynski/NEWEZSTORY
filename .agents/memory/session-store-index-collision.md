---
name: connect-pg-simple index-name collision
description: Why Google login / any session-backed request returned {"message":"relation \"IDX_session_expire\" already exists"} and blanked the app.
---

connect-pg-simple hardcodes its session-table index name as `IDX_session_expire` — it is NOT namespaced by the configured `tableName`. Postgres index names must be unique per schema, so if any *other* table already owns an index called `IDX_session_expire`, the session store's `createTableIfMissing` create-script fails on every boot, its table never gets created, and every session-touching request (i.e. all of them) returns `{"message":"relation \"IDX_session_expire\" already exists"}` instead of the app — looks like a "dead"/blank preview.

**Cause here:** a dead Replit-Auth `sessions` Drizzle table (removed feature) still declared `index("IDX_session_expire")`. It collided with the new Google-login store's `user_sessions` table.

**Why:** the two index names were identical and index names are schema-global.

**How to apply:**
- Fix = remove the leftover `sessions` table from the Drizzle schema AND free the index name in the DB. Once the name is free, connect-pg-simple's `to_regclass` check creates `user_sessions` cleanly and subsequent boots skip creation (no more error).
- This is a DB-state bug, so it must be fixed in EVERY environment. Dev: drop it directly / db:push. **Production: never run DDL directly (prod executeSql is read-only) — the schema source-of-truth change plus a RE-PUBLISH applies the drop via Replit's publish-time diff (a table drop shows a confirmation prompt in the Publish UI).** If a "won't publish / login broken in prod but fine in dev" report recurs, check prod for the stale `sessions` table before touching code.
