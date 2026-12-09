# 17 — Reconcile AGENTS.md with the Vibe workflow

Issue: #17. Type: `fix`. Branch: `fix/17-agents-md-workflow` from `dev`.

## Problem

`AGENTS.md` carries the pre-Vibe process and contradicts the managed `## Workflow`
block in the same file:

- `## Branches and worktrees` (`AGENTS.md:18-36`) documents three long-lived worktrees
  (`dev-backend` -> `.worktrees/backend`, `dev-frontend` -> `.worktrees/frontend`) owned by a
  "Backend agent" and a "Frontend agent". Neither agent exists in `.vibe/agents/`
  (builder, explore, librarian, planner, reviewer), and no `.worktrees/backend` exists.
  The real model is one worktree per issue: `.worktrees/<type>/<issue>-<slug>`, created by
  `.vibe/skills/git/scripts/spawn-builder.sh:66-89`.
- `AGENTS.md:54` says "Merge feature branches into `dev` with `--no-ff`". The workflow block
  (`AGENTS.md:161`) and `.vibe/skills/git/references/branching.md:102-103` squash-merge
  (`gh pr merge <n> --squash`), so one PR becomes one Conventional Commit.
- `## Verification` (`AGENTS.md:85-110`) repeats commands that `## Project` now owns, and its
  serve-check note (`npm run preview` + curl) is not run by any script or CI job
  (`.github/workflows/ci.yml` has no frontend test job).
- `docs/V2_SETUP.md:1` is titled "Vidfetch v2.4" while `backend/version.py:9` reads `2.6.3`
  on `dev` (bumped to the release version only by the release commit on `main`).

## Changes

### 1. `AGENTS.md` — rewrite `## Branches and worktrees`

Replace the table and bullets with the per-issue model. Keep it short; state:

- one worktree per issue under `.worktrees/<type>/<issue>-<slug>`, branch of the same name cut
  from `origin/dev` by `spawn-builder.sh`; `.worktrees/` is gitignored and removed after merge;
- `main` and `dev` stay in the main checkout, and `dev` is the integration branch;
- a Builder edits only the files its plan covers; `db/`, root Docker/CI and `docs/` are not
  off-limits, but they are called out in the plan so review sees them.

### 2. `AGENTS.md:54` — replace the `--no-ff` bullet

State: feature branches reach `dev` as squash-merged PRs (`gh pr merge <n> --squash`), so the
PR title alone becomes the commit; `dev` -> `main` is a human release PR merged with a merge
commit, per `.vibe/skills/git/references/release.md:12`. Keep the surrounding bullets
(commit types, no version numbers off `main`, one commit per prompt) unchanged.

### 3. `AGENTS.md` — trim `## Verification`

Keep the rules that `## Project` does not carry (real tests only, no `xfail`/`assert True`,
the `TEST_DATABASE_URL` gating and the never-production-database rule, the mutation check,
"do not merge unverified work"). Delete the command block and the `npm run preview`
serve-check line, pointing at `## Project` for the commands.

### 4. `docs/V2_SETUP.md:1` — drop the hardcoded version

`# Vidfetch v2.4 — Setup and Deployment Guide` becomes `# Vidfetch — Setup and Deployment Guide`.
Do not substitute another number: the version is `backend/version.py:9` and differs between
`dev` and `main`. If any other line in that document names a version, treat it the same way;
`scripts/check_v2.sh` at `docs/V2_SETUP.md:343` is a script name, not a version, so leave it.

## Out of scope

- No code, test or CI changes.
- Do not touch the `<!-- vibe-template:start -->` block: `init.sh` regenerates it.
- Do not rename `APP_VERSION` or bump it: that happens only in the release commit on `main`.

## Proof (paste the output in the PR)

```bash
# 1. The contradictions are gone
! grep -n -- '--no-ff' AGENTS.md
! grep -n -i 'dev-backend\|dev-frontend\|Backend agent\|Frontend agent' AGENTS.md
! grep -n 'npm run preview' AGENTS.md
! grep -n 'Vidfetch v2' docs/V2_SETUP.md

# 2. The workflow block is untouched by the change
git diff origin/dev... -- AGENTS.md | grep -c 'vibe-template'   # expect 0

# 3. The repo still checks out
env -u LD_LIBRARY_PATH ./scripts/check_v2.sh
```
