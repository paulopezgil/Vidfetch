# Commits

Write **small, frequent commits** using **Conventional Commits** format.

## Format

```
<type>(<scope>): <subject>

<body>

<footer>
```

- **type**: `feat`, `fix`, `docs`, `test`, `refactor`, `chore`, `perf`, `build`, `ci`
- **scope** (optional): area of change, e.g., `auth`, `db`, `ui`
- **subject**: lowercase, imperative, 50 chars max
- **body** (optional): explain *why* (not what)
- **footer** (optional): `BREAKING CHANGE: description` for major changes

## Examples

```
feat(auth): add refresh token endpoint

The old token-only flow required users to log in again after expiration.
This adds a secure refresh flow that keeps users logged in longer.

feat(auth)!: change token signing algorithm

BREAKING CHANGE: JWT tokens now use RS256 instead of HS256.
Clients must update their validation code.

fix(db): handle null connection pooling edge case

docs(readme): explain new refresh token flow
```

## Commit often

Commit small. Each commit should be a **complete, working state**. The test-first approach makes this natural:

1. Write a test.
2. Run it; it fails.
3. Write the minimum code to pass.
4. Commit: `feat(auth): add refresh endpoint`
5. Next feature / fix.

## Why commit types matter

Your commits drive the **version bump** automatically. When releasing:
- If commits are `feat*`: minor bump (e.g., v1.0.0 → v1.1.0)
- If commits are `fix*`: patch bump (e.g., v1.0.0 → v1.0.1)
- If any commit has `!` or `BREAKING CHANGE:`: major bump

Don't worry about bundling commits; the **PR is squashed**, so the history stays clean.

## References

- Branching: `branching.md`
- Pull requests: `feature-pr.md`
- Releases: `release.md`
