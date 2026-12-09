# Debugging

## 1. Reproduce

- Get the failure to happen on demand, with the smallest input you can find.
- Write down the exact command, input, and the observed vs expected result.
- If you can't reproduce it, say so and report what you tried. Don't "fix" something you can't see.

## 2. Capture it in a failing test

- Turn the reproduction into an automated test that fails now. It becomes the regression test and stays in the codebase.

## 3. One hypothesis at a time

- State one hypothesis: "the token expiry is compared in local time, not UTC".
- Pick a check that would prove it **wrong** (a log line, a debugger step, a narrower test) and run it.
- Confirmed: go to step 4. Disproved: discard it and form the next one. Never change two things at once.
- Read the error message and stack trace in full before guessing. Check recent changes (`git log -p`, `git diff origin/dev`) on the failing path.

## 4. Fix the cause, not the symptom

- Fix the cause you confirmed. Don't add a `try/except`, a retry, a sleep, a null check, or a special case just to make the error disappear.
- Don't loosen or delete the failing test to make it pass.
- Run the new test (green), then the whole suite.

## When to stop

- After three disproved hypotheses, step back: re-read the plan, the code path, and the test. Your model of the system is probably wrong somewhere.
- If the cause is outside the plan's scope (another component, infrastructure, `.vibe/` or `.github/`), stop and report it with your evidence.
