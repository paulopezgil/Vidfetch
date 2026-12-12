# Writing efficient queries

Follow these principles when writing database queries.

## Parameterized queries

**Always use parameterized queries.** Never concatenate strings.

```sql
-- ✅ GOOD (parameterized)
SELECT * FROM users WHERE id = $1 AND status = $2;

-- ❌ BAD (SQL injection risk)
SELECT * FROM users WHERE id = ${id} AND status = '${status}';
```

## Avoid N+1 queries

**N+1 problem:** Fetching a list of items, then fetching related data in a loop.

```python
# ❌ BAD (N+1 query)
users = db.query(User).all()  # 1 query
for user in users:
    posts = db.query(Post).filter(Post.user_id == user.id).all()  # N more queries

# ✅ GOOD (eager loading)
users = db.query(User).options(joinedload(User.posts)).all()  # 1 query with join
```

## Use EXPLAIN

For queries that touch large tables, run `EXPLAIN ANALYZE` to check the query plan:

```sql
EXPLAIN ANALYZE
SELECT u.*, p.* FROM users u
LEFT JOIN posts p ON p.user_id = u.id
WHERE u.status = 'active';
```

Look for:
- Full table scans (bad; add an index)
- High-cost operations
- Actual vs planned rows (significant difference = bad cardinality)

## Indexes

Add indexes deliberately:

```sql
-- Index on a commonly filtered column
CREATE INDEX idx_users_status ON users(status);

-- Composite index for multi-column WHERE/ORDER BY
CREATE INDEX idx_posts_user_created ON posts(user_id, created_at DESC);

-- Use CONCURRENTLY to avoid locking production traffic
CREATE INDEX CONCURRENTLY idx_new_column ON large_table(column);
```

## Transactions

Use transactions for multi-step operations:

```sql
BEGIN;
INSERT INTO orders (user_id, total) VALUES ($1, $2) RETURNING id;
INSERT INTO order_items (order_id, product_id) VALUES ($3, $4);
COMMIT;
```

If anything fails, the whole transaction rolls back.

## References

- Postgres rules: `postgres-rules.md`
- Migrations: `migrations.md` (adding indexes safely)
- Backend observability: Track query latency with OpenTelemetry
