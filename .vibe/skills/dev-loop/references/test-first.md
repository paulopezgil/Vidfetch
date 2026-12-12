# Test-first: red, green, refactor

## Red

- Take the next acceptance criterion (or plan step) and write **one** test for it.
- Name the test after the behaviour, not the function: `rejects an expired refresh token`.
- Run it and read the failure. It must fail **for the expected reason** (assertion, missing function), not because of a typo, import error, or broken setup. A test that fails for the wrong reason proves nothing.
- A test that passes straight away means the behaviour already exists, or the test doesn't test it. Find out which before going on.

## Green

- Write the least code that makes the test pass. Hard-coding is fine if the next test will force the general case.
- Run the test, then the suite for the area you touched. Everything that passed before must still pass.

## Refactor

- Only with all tests green. Remove duplication, improve names, simplify.
- Don't change behaviour while refactoring; if a test has to change, it is not a refactor.
- Run the tests again.

## Commit

- Commit after each green (or green + refactor) step: `feat(auth): reject expired refresh tokens`.
- Tests and the code they cover go in the same commit.

## Which tests

- Unit tests for logic, integration tests for boundaries (HTTP handlers, database queries, external APIs).
- For an API change: a test against the contract (status codes, response shape, errors).
- For a migration: a test that runs it on a copy of the schema, and the lint script in the database skill.
- Keep tests deterministic: no real network, no sleeps, fixed clocks and seeds.
