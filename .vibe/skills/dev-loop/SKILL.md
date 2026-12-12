---
name: dev-loop
description: >
  The Builder's working method: test-first (red, green, refactor), debugging
  (reproduce, failing test, one hypothesis at a time), and what counts as proof
  before saying a task is done. Load before implementing or fixing anything.
---

# Dev-loop Skill

How the Builder works, from the first test to "done".

| Task | Reference file |
|------|----------------|
| Implement a plan step | `references/test-first.md` |
| Fix a bug or a failing test | `references/debugging.md` |
| Decide whether you are done | `references/verification.md` |

## The loop

1. **Red.** Write one test for the next behaviour in the plan. Run it. Watch it fail for the reason you expect.
2. **Green.** Write the least code that makes it pass. Run the whole affected suite.
3. **Refactor.** Clean up with all tests green. Run them again. For backend code, move logic to where the backend skill's layout puts it (`references/python-service-layout.md` for FastAPI/FastMCP: thin endpoints, one function per file in `services/`).
4. **Commit.** One Conventional Commit per behaviour.
5. Repeat until every acceptance criterion in the plan has a passing test.

When something fails and you don't know why, switch to `references/debugging.md`. Before you say you're done, go through `references/verification.md`.

## Rules

- Never write production code without a failing test that needs it.
- Never claim a result you did not see in command output in this session.
- One hypothesis at a time; never patch a symptom.
- If the plan turns out to be wrong, stop and report. Don't improvise around it.
