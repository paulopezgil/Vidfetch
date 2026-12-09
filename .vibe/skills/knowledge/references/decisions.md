# Decisions (`.vibe/knowledge/decisions/`)

`.vibe/knowledge/decisions/` records **decisions made by the human with the main agent** — the "we decided X" memory that isn't an architecture record in `docs/adr/` (those are written by the Planner during planning; this folder is for decisions taken in conversation with you).

## Who writes

- The **main agent** writes a decision record whenever you make or confirm a decision (architecture, workflow, tooling, scope...). All agents may read them; only the main agent writes them, so records stay consistent.
- Subagents never write here; if a subagent surfaces a decision point, it reports it and the main agent records the outcome.

## Format

One file per decision: `.vibe/knowledge/decisions/<YYYY-MM-DD>-<slug>.md`

```markdown
# <Decision title>

- **Decided:** YYYY-MM-DD, by the human with the main agent
- **Decision:** one or two sentences, imperative ("Use Postgres for ...", "Never ...")
- **Context:** why this came up (link issue/PR/plan if any)
- **Alternatives considered:** what was rejected and why (short)
- **Consequences:** what changes because of this (files, workflows, agents)

Related: `docs/adr/0003-x.md`, issue #12
```

Rules: decide first, write immediately — a decision that lives only in chat is lost. Keep it short; link to the ADR/plan/PR for depth. If a later decision reverses an earlier one, add a new file that links back and says "supersedes <file>"; don't edit history.

## Reading

Before proposing an approach, the main agent (and Explore, when relevant) should skim `decisions/` — a rejected alternative is often listed there, and re-litigating a settled decision wastes a turn.
