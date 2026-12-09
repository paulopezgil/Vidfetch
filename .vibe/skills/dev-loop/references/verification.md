# Verification: what counts as done

You are done only when you can show each item below with output from **this session**. "It should work" is not evidence.

## Checklist

1. **Every acceptance criterion** in the issue and plan has a test, and you can name it.
2. **The full test suite passes.** Run it, don't assume it. Paste the summary lines (counts of passed and failed).
3. **Lint, type checks, and build pass**, if the project has them.
4. **Project checks for what you touched:**
   - OpenAPI spec changed: `.vibe/skills/backend/scripts/check-openapi.sh` passes. A breaking change needs an ADR in `docs/adr/` and a `!` in the PR title.
   - SQL migrations added: `.vibe/skills/database/scripts/lint-migrations.sh` passes.
5. **The change works end to end** where a test can't show it: run the app or command and show the output (or a screenshot for UI).
6. **No unrelated changes:** `git diff origin/dev --stat` lists only files the plan expects.
7. **Everything is committed:** `git status` is clean.

## Evidence in the PR

Pass the proof to `open-feature-pr.sh --evidence`: the test summary, the check output, and any manual run. Keep it short: summary lines, not full logs.

## If something fails

Don't open the PR. Fix it (see `debugging.md`), or stop and report what fails and why.
