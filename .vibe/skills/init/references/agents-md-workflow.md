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
