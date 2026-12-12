---
name: git
description: >
  Loaded when the agent needs to work with branches, commits, or PRs.
  Used by Planner for branch and commit conventions, and by Builder to create
  the issue branch, commit, and open the PR.
---

# Git Skill

This skill provides routing, reference files, and scripts for Git operations.

| Task | Reference file | Script |
|------|-----------------|---------|
| Understand branch names and structure | `references/branching.md` | `scripts/start-branch.sh` |
| Spawn a Builder in its own worktree (branch from dev + `vibe --agent builder`) | `references/branching.md` | `scripts/spawn-builder.sh` |
| Write good commits | `references/commits.md` | (none) |
| Create a feature PR with evidence | `references/feature-pr.md` | `scripts/open-feature-pr.sh` |
| Write the 6-bullet PR body | `references/pr-body.md` ([skill: 01a2509f-6517-75ff-9bc8-36b2392701d0]) | `scripts/open-feature-pr.sh --summary ...` |
| Fix a production bug | `references/hotfix.md` | `scripts/start-branch.sh hotfix ...`, `scripts/open-feature-pr.sh` |
| Release a version | `references/release.md` | (manual) |

## Before you start

1. **New branch?** Read `references/branching.md`, then run `scripts/start-branch.sh <feat|fix|hotfix> <issue> <slug>`.
2. **Committing?** Read `references/commits.md` for Conventional Commit format and when to commit.
3. **Opening a PR?** Read `references/feature-pr.md` and `references/pr-body.md` (the 6-bullet body), then run `scripts/open-feature-pr.sh --title ...` with `--summary` following the 6-bullet structure.
4. **Hotfix?** Read `references/hotfix.md`; same flow with type `hotfix` (branches from `main`, PR into `main`).

## Scripts

Paths are relative to this skill folder. Run them from the project root as `.vibe/skills/git/scripts/<name>.sh`.

**`scripts/spawn-builder.sh <feat|fix> <issue> <slug> "<brief>"`**
- Creates worktree `.worktrees/<type>/<issue>-<slug>` with branch `<type>/<issue>-<slug>` cut from `origin/dev` (fresh repo without `origin/dev`: falls back to `origin/main`, local `main`, or HEAD), makes sure the worktree has `.vibe/` (copies it from the main checkout when `.vibe/` is gitignored), then runs `vibe --agent builder "<brief>"` inside the worktree.
- The pre_tool guard allows the default agent to run exactly this plain call — it is the only way to spin up a Builder. `.worktrees/` is gitignored; remove a worktree after merge with `git worktree remove`.

**`scripts/start-branch.sh <feat|fix|hotfix> <issue> <slug>`**
- Creates `<type>/<issue>-<slug>` from `origin/dev` (or `origin/main` for hotfix; fresh repo: falls back to `origin/main`, local `main`, or HEAD) and switches to it, in the current checkout.
- Refuses if tracked files have uncommitted changes or the branch already exists.
- Commits the issue's plan (`docs/plans/<issue>-*.md`) as the branch's first commit, `docs(plan): <slug> (#<issue>)`, so plans live in the repository. Other untracked files come along uncommitted.

**`scripts/open-feature-pr.sh --title "<conventional title> (#<issue>)" [--summary TEXT] [--evidence TEXT]`**
- Pushes the branch and opens a PR into `dev` (or `main` for `hotfix/*`; fresh repo: `main` if `dev` is not on the remote yet).
- Checks the title is a Conventional Commit ending with `(#<issue>)`; `--title` is required.
- The body closes the issue and includes the summary, evidence, and the plan from `docs/plans/<issue>-*.md` if present.
- Refuses on `main`, `dev`, or with uncommitted changes to tracked files.

## Conventions

- **Branch names**: `feat|fix/<issue>-<slug>` or `hotfix/<issue>-<slug>`
- **Slugs**: kebab-case, at most 5 words, e.g., `add-refresh-tokens`
- **Commits**: Conventional Commits with optional scope, e.g., `feat(auth): add refresh tokens`
- **PR title**: One Conventional Commit that becomes the squash merge, e.g., `feat(auth): add refresh tokens (#123)`

See the reference files for details.
