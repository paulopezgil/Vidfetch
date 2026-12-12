# Postgres rules

**Postgres is the default database choice.** These are the core rules for using Postgres well.

Inspired by the Supabase Postgres best-practices skill (to be imported pinned).

## Row-level security (RLS)

Use RLS where multi-tenancy or per-user access control is needed:

```sql
-- Enable RLS on a table
ALTER TABLE posts ENABLE ROW LEVEL SECURITY;

-- Policy: users see only their own posts
CREATE POLICY posts_see_own ON posts
  FOR SELECT
  USING (auth.uid() = user_id);

-- Policy: users can only insert their own posts
CREATE POLICY posts_insert_own ON posts
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);
```

## Sensible types

| Type | Use when | Avoid |
|------|----------|-------|
| `uuid` or `bigint` | Unique IDs | `INT` for new projects |
| `text` | Strings of any length | `varchar(n)` (limits cause bugs) |
| `timestamptz` | Dates/times | `timestamp` (timezone problems) |
| `jsonb` | Flexible structured data | Overuse; prefer relational |
| `boolean` | True/false | `INT` / `CHAR(1)` |

```sql
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
```

## Constraints in the database

Let the database enforce constraints, not just the application:

```sql
CREATE TABLE posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  title TEXT NOT NULL CHECK (length(title) > 0),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  created_at TIMESTAMPTZ DEFAULT NOW()
);
```

This catches bugs that the application code would miss.

## Foreign key indexes

Always index foreign key columns for join performance:

```sql
CREATE TABLE order_items (
  id UUID PRIMARY KEY,
  order_id UUID NOT NULL REFERENCES orders(id),
  product_id UUID NOT NULL REFERENCES products(id)
);

-- Add these indexes
CREATE INDEX idx_order_items_order ON order_items(order_id);
CREATE INDEX idx_order_items_product ON order_items(product_id);
```

## References

- Migrations: `migrations.md`
- Queries: `queries.md`
- Supabase Postgres best-practices: <!-- link: add -->
