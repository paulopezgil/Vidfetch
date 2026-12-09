# Release process

A release moves finished work from `dev` into a tagged version on `main`. **A human does it**; agents don't open release PRs, merge, or tag. Release automation (version calculation, changelog, tags) is not set up yet.

## Manual steps

1. **Pick the version** `X.Y.Z` from the Conventional Commits on `dev` since the last tag (`git log $(git describe --tags --abbrev=0)..origin/dev --oneline`):
   - any `!` or `BREAKING CHANGE` → major (`X+1.0.0`)
   - any `feat` → minor (`X.Y+1.0`)
   - otherwise → patch (`X.Y.Z+1`)
2. **Open a PR `dev` → `main`** titled `vX.Y.Z - <headline>`.
3. **Merge it with a merge commit** (not squash), so `main` gets one release commit.
4. **Tag that commit:** `git tag -a vX.Y.Z -m "vX.Y.Z - <headline>"` and `git push origin vX.Y.Z`.
5. **Back-merge `main` → `dev`** with a PR, so hotfixes on `main` reach `dev`.

## References

- Conventional Commits: `commits.md`
- Branches: `branching.md`
- Hotfixes: `hotfix.md`
