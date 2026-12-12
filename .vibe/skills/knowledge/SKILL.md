---
name: knowledge
description: >
  Loaded when the agent needs the project knowledge base in .vibe/knowledge/:
  reading the wiki before exploring, maintaining wiki pages, recording or
  reading human decisions, or regenerating the deterministic repository map.
  Used by the Librarian subagent to keep the wiki current, by Explore to
  orient before searching, by the main agent for decisions, and by Builder to
  refresh the map after changing source files.
---

# Knowledge Skill

`.vibe/knowledge/` is the project's LLM-facing memory (every agent may write it — the pre-tool guard seals only `.vibe/hooks/`, `.vibe/hooks.toml` and `.vibe/config.toml`). Commit it — some projects `.gitignore` parts of `.vibe/`, never ignore `.vibe/knowledge/`. Two kinds of knowledge:

- **`wiki/`** — a small, curated wiki agents read instead of re-exploring the codebase: a generated `repo-map.md` (deterministic structure map) plus `index.md` and topic pages (LLM-curated prose with `path:line` citations and "verified at" stamps).
- **`decisions/`** — decisions made by the human with the main agent, one file per decision.

| Task | Reference file | Script |
|------|----------------|--------|
| Wiki layout, citations, repo-map, maintenance/lint loop | `references/wiki.md` | `scripts/repo-map.sh` |
| Recording / reading human decisions | `references/decisions.md` | (none) |

## Before you start

1. **Exploring?** Read `.vibe/knowledge/wiki/repo-map.md`, then `.vibe/knowledge/wiki/index.md`, then the topic pages for your area — and skim `.vibe/knowledge/decisions/` for settled decisions. Only then search the code. Verify every knowledge claim against the code before relying on it.
2. **Regenerating the map?** Run `.vibe/skills/knowledge/scripts/repo-map.sh` from the project root. Run it after branching and whenever source files change.
3. **Maintaining wiki pages?** Read `references/wiki.md` first. Only the Librarian subagent curates prose pages; the Builder regenerates the map for files it changed and reports them for the Librarian to document.
4. **Recording a decision?** The main agent writes it to `.vibe/knowledge/decisions/` per `references/decisions.md`, as soon as the human decides.

## Conventions

- Every factual wiki claim cites `path/to/file.ext:LINE` (or `:START-END`).
- Every wiki page ends with `Verified at <short-sha> (<YYYY-MM-DD>).`
- On conflict, the code wins; record both locations.
- `repo-map.md` is generated: do not hand-edit it.

See the reference files for details.
