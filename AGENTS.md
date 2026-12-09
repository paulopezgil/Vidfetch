# Vidfetch — Agent Rules

This file is the canonical repo-wide rulebook for every agent. Agent definitions
live in `.vibe/agents/*.toml`, with their system prompts in `.vibe/prompts/*.md`.

## Current state

- `main` — stable production releases only. Current release: `v2.7.0`.
- `dev` — active development and integration for the next release.
- The v2 rewrite is released; there is no long-lived `v2` branch anymore.
- v2 stack: React + FastAPI + **PostgreSQL** + **local email/password sessions**
  + shared media cache. Supabase and Google OAuth are gone.

The v2 design is `docs/ARCHITECTURE_V2.md`. `docs/V2_SETUP.md` explains
local/production setup, and `docs/IMPLEMENTATION_STATUS.md` tracks progress.
The root `README.md` documents the shipped application.

## Branches and worktrees

Worktrees live inside the main checkout under `.worktrees/` (gitignored).

| Branch | Worktree | Owner |
| --- | --- | --- |
| `main` | main checkout, during release only | Orchestrator |
| `dev` | main checkout | Orchestrator |
| `dev-backend` | `.worktrees/backend` | Backend agent |
| `dev-frontend` | `.worktrees/frontend` | Frontend agent |

- One branch per worktree.
- Merge into a branch from the worktree that has it checked out.
- Backend agent edits only `backend/**`; frontend agent edits only
  `frontend/**`. Database migrations (`db/`), root Docker/CI, and docs are
  orchestrated at the `dev` level.
- After changing agent files on `dev`, sync the worktrees with
  `git -C .worktrees/backend merge dev` and
  `git -C .worktrees/frontend merge dev`.

## Versioning and commits

- `MAJOR.MINOR.PATCH`, chosen only at release time from `main`.
- Tags keep the `v` prefix (`v2.0.0`).
- `backend/version.py:APP_VERSION` is the single version source; bump it only in
  the release commit on `main`.
- **Every commit created on `main` starts with the version tag**, including
  release, merge and direct-main maintenance commits:
  `v2.6.3: release`, `v2.6.3: merge dev into main`,
  `v2.6.4: fix(frontend): ...`.
- Conventional Commits on `dev` and feature branches:
  `feat:`, `fix:`, `refactor:`, `chore:`, `docs:`, `test:`, `build:`, `ci:`.
  Never put version numbers on development or feature commits.
- One commit per bounded agent prompt; leave the tree clean.
- Merge feature branches into `dev` with `--no-ff` and a conventional message.
- The operational branch/worktree/release rules are recorded in the
  **`git` skill** (`.vibe/skills/git/`). Load it before
  branching, merging, releasing, tagging, pushing or opening GitHub issues/PRs.

## v2 architecture guardrails

- PostgreSQL is the application database (psycopg 3 pool, repository/service
  layer). Local SQLite is v1 only. Supabase is not a dependency.
- All application tables live in the schema named by `DB_SCHEMA` (default
  `public`; a dedicated schema such as `vidfetch` is supported). Backend SQL
  must use the validated schema helper, never a hardcoded `public.` prefix.
  Migrations are rendered from `db/templates/` with the same schema.
- Authentication is local: Argon2id `profiles.password_hash` plus opaque bearer
  tokens whose SHA-256 hashes live in `auth_sessions`. `/api/auth/register`,
  `/api/auth/login`, `/api/auth/logout`, and `/api/auth/password` are the auth
  surface. Never log raw tokens or password hashes.
- `profiles.is_approved` and `profiles.app_role` are the authorization source of
  truth. Pending users may call `/api/me`, `/api/health`, logout, and their own
  password change only.
- Media files are a global cache; users own jobs/library entries, not shared
  files. User deletion must not delete shared media.
- Dedupe key is `(canonical_id, options_hash)`; claims are atomic with leases.
- The queue is the `download_jobs` table; use `FOR UPDATE SKIP LOCKED`.
- Progress is polled. Media uses short-lived HMAC-signed URLs; JSON API uses
  opaque Bearer session tokens.
- Store relative media paths and resolve them under `DOWNLOAD_DIR`; reject
  traversal, symlinks, and absolute paths.
- Reject SSRF/private URLs unless `ALLOW_PRIVATE_URLS=true` (trusted local tests
  only). Never enable it in production.
- Never expose `DATABASE_URL`, `MEDIA_TOKEN_SECRET`, password hashes, or session
  tokens in the frontend, logs, or errors.

## Verification

From the relevant worktree:

```bash
# Backend
python3 -m pytest backend/tests -q
python3 -c "import backend.app.main"

# Backend with real PostgreSQL (migrated throwaway DB)
TEST_DATABASE_URL=postgresql://... python3 -m pytest backend/tests -q

# Frontend
cd frontend && npm run build
# serve-check: npm run preview + curl -> 200

# Integrated v2
./scripts/check_v2.sh
```

- Tests must be real. No `xfail`, `assert True`, or “did not raise” tests.
- Integration tests are gated by `TEST_DATABASE_URL`; the DB must have
  `db/migrations` applied and must not be the production database.
- Run a mutation check for new behavior: break it, confirm the specific test
  fails, then revert.
- Do not merge unverified work. Report exact commands and results.

## Project

### Commands
- Install backend deps: `pip install -r backend/requirements.txt -r backend/requirements-dev.txt`   <!-- .github/workflows/ci.yml:29, README.md:518 -->
- Test: `python3 -m pytest backend/tests -q`   <!-- scripts/check_v2.sh:15, README.md:539, .github/workflows/ci.yml:31 -->
- Test against real PostgreSQL: `TEST_DATABASE_URL=postgresql://... python3 -m pytest backend/tests -q`   <!-- README.md:542, backend/tests/integration/conftest.py:31 -->
- Single test: `python3 -m pytest backend/tests/v2/test_auth.py -q`   <!-- no pytest config file; plain pytest defaults -->
- Install frontend deps: `npm ci` in `frontend/`   <!-- .github/workflows/ci.yml:47 -->
- Build: `cd frontend && npm run build` (= `tsc && vite build`)   <!-- frontend/package.json:8, README.md:545 -->
- Dev server (Docker): `docker compose up --build` → frontend :5173, backend :8000   <!-- README.md:93, docker-compose.yml:116,155 -->
- Dev server (no Docker): `uvicorn backend.app.main:app --reload --port 8000` and `cd frontend && npm run dev`   <!-- README.md:519,530, frontend/vite.config.ts:53 -->
- Render migrations: `python3 scripts/render_migrations.py` (`--check` to verify committed output)   <!-- scripts/render_migrations.py:134-201, --check at :168, .github/workflows/ci.yml:81 -->
- All local checks: `./scripts/check_v2.sh` (backend tests + frontend build + migration render/parse)   <!-- scripts/check_v2.sh:9-42 -->
- Lint: `ruff check backend`   <!-- pyproject.toml (root), backend/app/api/routes/ruff.toml (stricter endpoint limits) -->
- Lint status: config added 2026-12-09 but never run — `ruff` is not in `backend/requirements*.txt` and is not installed, so the existing code has not been checked against it yet.
- Type check: only `tsc`, as the first half of `npm run build`; there is no separate frontend typecheck script   <!-- frontend/package.json:8, frontend/tsconfig.json:11-16 -->
- Verified 2026-12-09: `./scripts/check_v2.sh` → 915 passed, 68 skipped, frontend build OK, migrations render and parse.

### Layout
- `backend/app/`: the shipped v2 FastAPI app — `main.py` app factory, `api/routes/` (one router module per resource, several handlers per file), `services/` (repository layer + download worker, several functions per file), `core/`, `models/`
- `backend/tests/v2/`: unit/API tests against fakes; `backend/tests/integration/`: real-PostgreSQL tests gated by `TEST_DATABASE_URL`
- `frontend/src/`: React SPA — `pages/`, `components/`, `player/`, `offline/`, `auth/`, `theme/`, `i18n/`, `lib/`
- `db/templates/`: schema-aware SQL with `{{schema}}` placeholders; `db/migrations/`: rendered output, committed
- `scripts/`: migration render/apply, admin CLI wrappers, `check_v2.sh`
- `docs/`: `ARCHITECTURE_V2.md`, `V2_SETUP.md`, `IMPLEMENTATION_STATUS.md`, plus `adr/` and `plans/`

### Stack
- Language: Python 3.11 (backend/Dockerfile:11, .github/workflows/ci.yml:20); TypeScript 5.5 with `strict` + `noEmit` (frontend/package.json:23, frontend/tsconfig.json:13-16)
- Framework: FastAPI (backend/requirements.txt:2) plus React 18 / Vite 5 (frontend/package.json:12,24)
- Database: PostgreSQL 16 via psycopg 3 pool (docker-compose.yml:28, backend/requirements.txt:7-8)
- Node: 22 (frontend/Dockerfile:6, .github/workflows/ci.yml:43)
- Package manager: pip with `requirements*.txt` (the root `pyproject.toml` holds Ruff config only, no dependencies); npm with `package-lock.json`
- CI: GitHub Actions, `.github/workflows/ci.yml` — backend pytest, frontend build, Docker image builds, migration SQL parse, PostgreSQL migration apply

### Gotchas
- **Two backends live in `backend/`.** `backend/app/` is v2 and is the only one shipped (backend/Dockerfile:37-38). `backend/main.py`, `backend/routers/`, `backend/services/`, `backend/models/`, `backend/config.py` and `backend/database.py` are the legacy v1 SQLite app: still tracked, still exercised by `backend/tests/test_*.py`, deliberately left alone (backend/app/core/config.py:9-11). Do not put v2 code in the v1 modules.
- Integration tests skip silently unless `TEST_DATABASE_URL` is set, and CI never sets it (.github/workflows/ci.yml:31) — a green CI run says nothing about them.
- The local `db` container publishes no host port on purpose (docker-compose.yml:22-26); use `docker compose exec db psql ...`.
- Never hand-edit `db/migrations/` — edit `db/templates/` and rerun `scripts/render_migrations.py`, or the `--check` step fails (scripts/render_migrations.py:168-186).
- Env vars (names only; see `.env.example`): `DATABASE_URL`, `DB_SCHEMA`, `MEDIA_TOKEN_SECRET`, `PUBLIC_API_URL`, `DOWNLOAD_DIR`, `CORS_ORIGINS`, `ALLOW_PRIVATE_URLS`, plus `VITE_API_BASE` for the frontend.
- `data/` (`yt-dlp.db`, v1 leftovers) and `downloads/` (media files) at the repo root are gitignored runtime state, not source.
- `python3 -m pytest` runs on bare pytest defaults: the only pytest configuration is the `integration` marker registered at backend/tests/conftest.py:7-11.
- A Vibe-spawned shell inherits an `LD_LIBRARY_PATH` from the VS Code extension that breaks the system `ffmpeg`; 3 `backend/tests/test_ytdlp_service.py` tests then fail with `CalledProcessError`, and `./scripts/check_v2.sh` stops there because of `set -e`. The code is fine: rerun with `env -u LD_LIBRARY_PATH`.
- Version differs by branch: `backend/version.py:9` reads `2.6.3` on `dev`; the release commit on `main` bumps it (`v2.7.0` is the current release). Do not copy a version number from `main` when working on `dev`.
- Documentation drift: `docs/V2_SETUP.md:1` is still titled "v2.4".

<!-- vibe-template:start -->
<!-- Managed by .vibe/skills/init: edit .vibe/skills/init/references/agents-md-workflow.md and rerun init.sh. Changes made here are overwritten. -->
## Workflow

The default agent (plain `vibe`, no `--agent`) is the single user-facing agent and runs the whole loop — it orchestrates: plans, dispatches, reviews, escalates. The guard gives it full local permissions; only remote git operations (push, merge on the host) ask for human approval.

**Flow:** GitHub issue → the default agent spawns the **Planner** subagent, which outlines the plan in `docs/plans/<issue>-<slug>.md` (spawning **Explore** subagents for `path:line` research) → **a human approves the plan** → the default agent dispatches a **Builder as a separate process** via `.vibe/skills/git/scripts/spawn-builder.sh <feat|fix> <issue> <slug> "<brief>"` — a worktree under `.worktrees/` with the branch cut from `dev`, then `vibe --agent builder "..."` inside it (never an in-session `agents_spawn` child, which would inherit the parent's hook rules) → the Builder works test-first on `feat/<issue>-<slug>`, commits the plan first, and opens a PR into `dev` (6-bullet body per `git` skill's `references/pr-body.md`) → a fresh-context **Reviewer** subagent returns an adversarial pass/fail with `path:line` → on fail, findings go back to the Builder on the same branch (**max 2 retries**, then escalate to the human with the PR marked blocked) → on pass, the main agent posts a **short bulleted summary of the PR** to the human and merges it into `dev` itself with `gh pr merge <n> --squash` — the guard hook turns that merge into a human approval prompt.

**One issue = one branch = one plan.**
- Plans: `docs/plans/<issue>-<slug>.md`. The Builder commits the plan first on its branch.
- Decisions: `docs/adr/`.
- Project knowledge: `.vibe/knowledge/wiki/`. Before exploring the code, read `.vibe/knowledge/wiki/repo-map.md` and `.vibe/knowledge/wiki/index.md`. The Librarian subagent keeps the pages current. Explore drift is captured automatically: the `explore-drift` hook writes each Explore answer's drift section to `.vibe/knowledge/wiki/.drift/`, and the `librarian-drift-enforce` hook blocks the main agent's final answer until it spawns the **Librarian** subagent with the pending drift files. `.vibe/knowledge/` is the one part of `.vibe/` every agent may write.

**Branches and commits**
- `feat/<issue>-<slug>` or `fix/<issue>-<slug>` from `dev`; `hotfix/<issue>-<slug>` from `main`. Slug: kebab-case, at most 5 words. Create the branch with `.vibe/skills/git/scripts/start-branch.sh`.
- Conventional Commits: `<type>(<scope>): <subject>`. A breaking change needs a `!` and an ADR.
- PR titles are a Conventional Commit ending in `(#<issue>)`. Open PRs with `.vibe/skills/git/scripts/open-feature-pr.sh`.

**Merging:** the main agent owns `dev` on the remote **via PR merges only** — it runs `gh pr merge <n> --squash` and the guard asks a human to confirm **every** merge, after the agent shows a short bulleted PR summary. The PR's base is set when the PR is created (`gh pr create --base dev`) — `gh pr merge` has no `--base` flag, so the guard asks the human to confirm the target rather than reading it from the command; `--admin` and `--auto` merges and PR base retargeting are denied. Direct pushes to `dev` are denied for every agent, so each change to `dev` arrives as a reviewable PR. Agents may open PRs to any branch (e.g. `dev` → `staging`) but may never merge into anything except `dev`, never push protected branches (`main`, `prod`, `staging`, `uat`, ... — `GUARD_PROTECTED_BRANCHES` in `hooks/lib/guard.sh`), and never force-push. The main agent may delete merged feature branches (`git push origin --delete feat/<issue>-<slug>`) to keep the remote tidy, but **only when a human asks or approves each deletion** — never automatically after a merge, since the branch may still be in use. Deleting protected or agent-owned branches is denied outright. `dev` → `main` is a human release PR, tagged. On GitHub, set branch protection on `dev` to require a pull request before merging (blocks direct pushes) and allow the agent to merge; require humans on every other branch — the local guard is only the early-warning layer.

**Skills:** load the skill for the work before starting; it is not always loaded automatically.

| Work | Skill |
|---|---|
| Branches, commits, PRs, hotfixes, releases | `git` |
| API endpoints, OpenAPI, errors, auth, logging | `backend` |
| Schema, migrations, queries | `database` |
| UI components, state, accessibility | `frontend` |
| Writing code or fixing bugs (test-first, debugging, proof of done) | `dev-loop` |
| The 6-bullet PR body (what, why+issue, files, tests/evidence, risks, rollback) | `git` → `references/pr-body.md` |
| Reading the wiki or recording/reading decisions (`.vibe/knowledge/`) | `knowledge` |

**Subagents** (spawned with `agents_spawn`, read-only unless noted): `planner` (turns an issue into a plan in `docs/plans/`), `explore` (research, answers with `path:line`), `reviewer` (adversarial PR review, fresh context per PR), `librarian` (keeps `.vibe/knowledge/wiki/` current). Only `builder` is also a human-selectable agent (`vibe --agent builder`); the rest are subagents, not selectable with `--agent`.

**Decisions:** when you (the human) make a decision with the main agent, the main agent records it in `.vibe/knowledge/decisions/` per the `knowledge` skill's `references/decisions.md`. All agents read decisions before proposing approaches.
<!-- vibe-template:end -->
