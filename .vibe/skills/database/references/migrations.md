# Database migrations

Migrations are **forward-only** changes to the database schema. They must be safe for zero-downtime deployments.

## Principles

- **Never edit an applied migration.** Once deployed, a migration is immutable. Create a new one to fix it.
- **Small steps.** One logical change per migration. If you're adding a column with a default and an index, consider splitting them.
- **Expand, then contract.** To remove a column, first deploy a migration that removes its usage from code, then deploy a schema migration that removes the column.
- **Test rollback.** Every migration should have a rollback plan (though rare in practice, we document it).

## Zero-downtime changes

| Change | Safe? | Method |
|--------|-------|--------|
| Add nullable column | ✅ Yes | Add column; no downtime |
| Add NOT NULL column | ❌ No | Add nullable → backfill → NOT NULL constraint (3 migrations) |
| Add index | ✅ Yes (Postgres) | Use `CONCURRENT` to avoid locking; `CREATE INDEX CONCURRENTLY` |
| Remove column | ✅ Yes | Remove from code first; deploy code; then deploy migration |
| Rename column | ⚠️ Careful | Requires code change to handle both names during transition |
| Change column type | ❌ No | Add new column → backfill → update code → drop old (multiple migrations) |

## Migration file format

Migrations are SQL files in `migrations/` directory, named `<timestamp>_<description>.sql`:

```sql
-- Migration: Add refresh token support to auth tokens
-- 2026-12-03_add_refresh_token_support.sql

BEGIN;

-- Add new columns (nullable: no table rewrite)
ALTER TABLE auth_tokens
  ADD COLUMN refresh_token_hash VARCHAR(255) NULL,
  ADD COLUMN refresh_expires_at TIMESTAMPTZ NULL;

-- Backfill only if needed, in batches, in a separate migration.

-- Rollback: ALTER TABLE auth_tokens DROP COLUMN refresh_token_hash, DROP COLUMN refresh_expires_at;

COMMIT;
```

`CREATE INDEX CONCURRENTLY` cannot run inside a transaction, so the index goes in its own migration file without `BEGIN`/`COMMIT`:

```sql
-- 2026-12-03_add_refresh_token_index.sql
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_refresh_token_hash
  ON auth_tokens(refresh_token_hash);

-- Rollback: DROP INDEX CONCURRENTLY idx_refresh_token_hash;
```

## Linting

Run Squawk on every new migration before committing it:

```bash
.vibe/skills/database/scripts/lint-migrations.sh            # new *.sql under migrations/ on this branch
.vibe/skills/database/scripts/lint-migrations.sh path/to/0042_x.sql
```

Squawk reads the SQL only (it does not connect to a database) and flags statements that lock or break a live Postgres database, for example:
- `CREATE INDEX` without `CONCURRENTLY` (blocks writes while it builds)
- adding a column with `NOT NULL` or a volatile default in a way that rewrites the table
- changing a column type, renaming a column or table (breaks running code)
- adding a constraint without `NOT VALID` (scans the table under lock)

It does not know your application code: it can't tell whether a dropped column is still used, or find N+1 queries. Those stay a review job.

## References

- Queries: `queries.md`
- Postgres rules: `postgres-rules.md`
- Squawk: https://www.squawk.io/
- Timescale pg-aiguide: <!-- link: add -->
