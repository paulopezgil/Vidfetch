# Mistral Vibe Autonomous Harness

A drop-in `.vibe/` harness that makes Mistral Vibe fully autonomous in your project. The main agent stays in charge and gets a small set of tools — guard hooks, specialized subagents, reusable skills — instead of a rigid hard-coded process. A Git-based workflow (feature branches, PRs) is enforced on the remote: the main agent owns the `dev` branch (it may push it and merge PRs into it, with a human confirming each merge), while `main` and release branches stay human-only; local work stays completely free.

## Install

To install the harness as a `.vibe/` folder, run the following commands:

```bash
cd my-project
git clone --depth 1 -b dev https://github.com/paulopezgil/mistral-vibe-autonomous-harness .vibe
rm -rf .vibe/.git
```

To keep `.vibe/` out of your repo (your own local setup, nothing committed):

```bash
echo '.vibe/' >> .gitignore
```

To update `.vibe/` to the latest template, re-clone over it and rerun `/init`:

```bash
rm -rf .vibe
git clone --depth 1 -b dev https://github.com/paulopezgil/mistral-vibe-autonomous-harness .vibe
rm -rf .vibe/.git
# then in vibe: /init
```

## What's inside

### Guardrails (hooks)

Two small hook scripts Vibe runs automatically (wired up in `hooks.toml`):

- **`session-agent`** (`hooks/session-agent.sh`) — on every model call, records which agent this session is running, so the guard knows which rules apply; forgotten again at session end.
- **`pre-tool-guard`** (`hooks/pre-tool-guard.sh`) — before every file write or shell command, checks it against the rules in `hooks/lib/guard.sh`: allow, deny, or ask you. If the guard itself fails, the call is denied (strict mode).

What they enforce, at a high level:

- **Anything local is allowed** — commits, branches, tests, pushing feature branches, opening PRs. No permission pop-ups for day-to-day work.
- **The guard's own wiring is protected** — agents can't modify `.vibe/hooks/`, `.vibe/hooks.toml` or `.vibe/config.toml` (the rules, their registration and auto-approve settings), nor `.github/` outside `.github/workflows/` (CI is excepted so a fresh repo can set up its own checks). The rest of `.vibe/` — agents, prompts, skills, `knowledge/` — is ordinary project config agents may maintain. Note the trade-off: `.vibe/skills/*/scripts/` is writable and the shell check exempts those scripts by path, so GitHub branch protection remains the real backstop.
- **`dev` is owned by the main agent on the remote, via PRs only** — it may run `gh pr merge <n> --squash`, but the guard turns every merge into an approval prompt for you, to confirm the PR targets `dev` (the agent shows you a short bulleted PR summary first). A PR's base is fixed when it is created (`gh pr create --base dev`); `gh pr merge` has no `--base` flag, so the guard cannot read it and asks instead. `--admin` and `--auto` merges are denied, as is retargeting a PR's base. Direct pushes to `dev`, pushes that could move `main` or release branches (`prod`, `staging`, `uat`, ... — configurable via `GUARD_PROTECTED_BRANCHES`), remote branch deletions, and force-pushes are denied for everyone; agents may open PRs to any branch but only ever merge into `dev`. The main agent may also **delete merged feature branches** (`git push origin --delete feat/<issue>-<slug>`), but each deletion is an approval prompt for you — it is never done automatically after a merge. Branch protection on GitHub is the backstop: require a pull request before merging on `dev` (so direct pushes are rejected there too), and require humans on every other branch.

### Skills

* `/init` — run it once after installing (rerun it after updating `.vibe/`). It creates `docs/`, writes `AGENTS.md` (workflow + your project's commands and layout), and sets up `.gitignore`. It never commits.
* `git` — branches and PRs via `start-branch.sh`, `spawn-builder.sh`, `open-feature-pr.sh`, plus the 6-part PR body in `references/pr-body.md`.
* `dev-loop` — the Builder's working method: test-first (red → green → refactor, one Conventional Commit per behaviour), one hypothesis at a time when debugging, and a proof-of-done checklist (`references/verification.md`) before claiming anything works.
* `backend` — API work: OpenAPI spec as source of truth (validated with `scripts/check-openapi.sh`), RFC 9457 problem-details errors, auth checked on every request, OpenTelemetry structured logs, and for FastAPI/FastMCP a thin-endpoints layout with logic in `services/<concept>/`, one function per file.
* `database` — schema and queries: forward-only zero-downtime migrations (expand then contract, `CONCURRENTLY` indexes, rollback note each, linted with `scripts/lint-migrations.sh`), parameterized queries with no N+1, Postgres RLS and constraints.
* `frontend` — UI work: small composable components with colocated tests, props over global state, no business logic in views, semantic HTML first, keyboard navigation and WCAG AA contrast.
* `llm` — the house prompt format (`references/prompt-format.md`): prompts in version-controlled files, opening paragraph, `#` sections, bulleted guidelines.
* `knowledge` — the project memory in `.vibe/knowledge/`: `wiki/` pages (kept current by the `librarian` subagent) and `decisions/` records of what you decide with the main agent. References: `wiki.md` (layout, citations, repo-map, maintenance) and `decisions.md` (decision record format).

### Agents

- **`vibe` (default)** — the main agent you talk to: it plans and dispatches work.
- **`vibe --agent builder "..."`** — a builder with full local access; it codes test-first, opens PRs, never merges.
- **Subagents only** (not selectable with `--agent`) — `planner` (turns an issue into a plan), `explore` (research), `reviewer` (checks PRs), `librarian` (keeps the wiki current). `builder` is the only helper that is also a main agent, because the harness dispatches it as an isolated process in its own worktree.

### Memory

- **`.vibe/knowledge/wiki/`** — the project's memory, so agents don't re-explore everything each session: a generated `repo-map.md` (structure map, correct by construction) plus curated topic pages with `path:line` citations. `.vibe/knowledge/` is the one part of `.vibe/` every agent may write.
- Regenerate the map with `.vibe/skills/knowledge/scripts/repo-map.sh`; the `librarian` subagent keeps the pages current, fed by Explore drift captured through hooks.

## Suggested Workflow

1. You ask for something ("implement issue #12").
2. The main agent writes a short plan into `docs/plans/` — **you approve it**.
3. It starts a builder in its own worktree (`.worktrees/`, branch from `dev`) via `spawn-builder.sh`; the builder codes test-first and opens a PR.
4. A reviewer agent double-checks the PR; if it fails, the builder fixes it (up to 2 tries), otherwise it comes back to you.
5. **You merge** the PR. Releases to `main` are always merged by a human and tagged.
