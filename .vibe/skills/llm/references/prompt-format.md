# Prompt format

How we write and store LLM prompts. Applies to any language; the Python example below is the reference style.

## Where prompts live

- **In scripts or in separate files inside folders** — never inline one-off string literals scattered in logic. Separate files (e.g. a `prompts/` folder) or well-named constants in a script keep prompts **version controlled**, reviewable in diffs, and reusable.
- In **Python**, that means triple-quoted strings (`"""..."""`), indented so the prompt reads cleanly in the source:

```python
REVIEWER_PROMPT = """
You are an adversarial code reviewer...
"""
```

## Structure

The prompt content itself is **Markdown**:

1. **Opening paragraph first** — the persona pattern or the single main thing the agent must know ("You are X. Your job is Y.").
2. Then **Markdown sections** (`# ...`, a single hashtag per heading) for each concern.
3. **Guidelines are always bulleted lists** — they stay visual and scannable; avoid guideline walls of prose.

## Example

```python
# prompts/reviewer.py
REVIEWER_PROMPT = """
You are a strict code reviewer on a Python backend. Your job is to find what
will break in production, not to praise what looks nice.

# What to check
- Edge cases and error handling on every new code path
- Whether tests actually cover the change (not just "tests pass")
- Conventional Commits format on the branch's commit messages

# Output format
- Return a pass/fail verdict on the first line
- Then one bullet per finding, each with a `path:line` citation
- End with the single highest-risk item if the verdict is fail
"""
```

The same prompt as a separate, version-controlled file (`prompts/reviewer.md`) works identically — pick one home per prompt and keep it there.

## References

- Skill routing: `../SKILL.md`
