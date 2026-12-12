<!-- Migrated from the pr-summary skill: [skill: 01a2509f-6517-75ff-9bc8-36b2392701d0] -->
# PR body format

Fixed 6-bullet structure for every PR opened into `dev` (or `main` for hotfixes):

```markdown
## Summary
- **What:** <one sentence — what this PR changes>
- **Why:** <the problem; the issue it resolves>
- **Files:** <files changed, grouped by area, one line each>
- **Tests / evidence:** <commands run + key output lines, pasted>
- **Risks:** <what could break; what was checked against it>
- **Rollback:** <revert the squash commit, or concrete undo steps>

Closes #<issue>
```

## Section rules

- **What** — one sentence, present tense, user-facing outcome ("Adds refresh-token rotation to the auth API").
- **Why** — the problem, not the solution. Link the issue. If there is no issue, say what user-visible problem this fixes.
- **Files** — group by area (`auth/`, `tests/`, `docs/`). One line per file or group with the reason it changed. No full diffs.
- **Tests / evidence** — the exact commands (`npm test`, `lint-migrations.sh`, `check-openapi.sh`) and the relevant output. Paste, don't paraphrase. If a check couldn't run, say which and why.
- **Risks** — the honest list: migrations, breaking changes, performance, security. Each risk gets the mitigation or "accepted".
- **Rollback** — default is "revert the squash merge commit". If the change has data effects (migrations), give the concrete down-migration or restore steps.

## Example

```markdown
## Summary
- **What:** adds expiring refresh tokens with rotation on use
- **Why:** refresh tokens currently never expire; issue #123
- **Files:** `src/auth/refresh.ts` (rotation logic), `src/auth/tokens.ts` (expiry), `tests/auth.test.ts` (new cases), `docs/adr/0004-refresh-rotation.md` (decision)
- **Tests / evidence:** `pytest tests/auth.test.ts -q` → 41 passed; `check-openapi.sh` → no breaking changes
- **Risks:** existing sessions are logged out on deploy — accepted, announced in #123; migration backfills expiry
- **Rollback:** revert the squash commit; down-migration `alembic downgrade -1` restores nullable expiry

Closes #123
```
