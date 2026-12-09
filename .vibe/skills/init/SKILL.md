---
name: init
description: >
  Sets up a project for this Vibe workflow (Planner, Builder, PRs into dev):
  creates docs/plans and docs/adr, updates .gitignore, and writes AGENTS.md
  with the workflow and the project's commands, layout and stack. Run once
  after copying .vibe/ into a project, and again after updating .vibe/.
  For the default agent only.
user-invocable: true
---

# Init Skill

Sets up the host project. Run it with Vibe's **default agent** (`vibe` with no `--agent`), as `/init` or "run the init skill". The Planner can only write in `docs/plans/` and `docs/adr/`, and the Builder can't change files on `main` or `dev`, so neither of them has this skill.

| Step | Reference file | Script |
|------|----------------|--------|
| 0. Brand-new project: create the git repo (main + dev) | | `scripts/new-project.sh` |
| 1. Fixed setup | | `scripts/init.sh` |
| 2. Find commands, layout, stack | `references/agents-md-project.md` | (none) |
| 3. Write the `## Project` section | `references/agents-md-project.md` | (none) |
| 4. Check the test command | | (none) |
| 5. Ruff config (FastAPI/FastMCP) | `../backend/references/python-service-layout.md` | (none) |
| 6. Report and stop | | (none) |

`references/agents-md-workflow.md` is the workflow block that `init.sh` puts into AGENTS.md word for word. Don't copy or edit it yourself.

## Steps

0. **No git repo yet?** Run `.vibe/skills/init/scripts/new-project.sh` from the project root first. It only works in a fresh, otherwise empty directory that already has `.vibe/`; it creates `main` with one empty commit plus a `dev` branch, and refuses otherwise.
1. **Run** `.vibe/skills/init/scripts/init.sh` from the project root and report what it changed. If it fails, stop and show the error.
2. **Explore.** Start Explore subagents to find the commands, layout and stack, following `references/agents-md-project.md`. Ask each one a narrow question (for example "which commands does CI run, with path:line", or "what do the top-level folders contain").
3. **Write only the `## Project` section** of AGENTS.md, following `references/agents-md-project.md`. Leave everything between `<!-- vibe-template:start -->` and `<!-- vibe-template:end -->` alone. If the section already has content, update it rather than starting over. Anything you can't confirm from a file is a `TODO: …`.
4. **Ask the user** (with `ask_user_question`) before running the test command once to check that it works. Record the result; if it fails, add a `TODO:` with what went wrong rather than changing the command on a guess.
5. **Ruff (FastAPI or FastMCP projects only).** Ask the user (with `ask_user_question`) whether to add the Ruff config from the backend skill's `references/python-service-layout.md` ("Checking it with Ruff"): the root lint settings, plus a strict `ruff.toml` in the routers (and tools) folder. Never overwrite an existing Ruff config. If the project already has one (`ruff.toml`, `.ruff.toml`, or `[tool.ruff]` in `pyproject.toml`), show the suggested changes instead of applying them.
6. **Report and stop.** Show `git status` and `git diff -- AGENTS.md`, list the remaining TODOs, and stop. Don't commit.

## Running it again

After `.vibe/` is updated, run the skill again: `init.sh` refreshes the workflow block, and step 3 updates the project section.
