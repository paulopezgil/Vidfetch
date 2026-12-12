# Hotfix workflow

A hotfix is a **critical production fix** that bypasses the normal workflow and goes straight to `main`.

## Process

1. **Create hotfix branch from main:**
   ```bash
   .vibe/skills/git/scripts/start-branch.sh hotfix <issue> <slug>
   # Branch: hotfix/<issue>-<slug> from origin/main
   ```

2. **Fix the bug (test-first):**
   ```bash
   # Write tests, make commits
   git commit -m "fix(...): describe the fix"
   ```

3. **Open PR to main (not dev):**
   ```bash
   .vibe/skills/git/scripts/open-feature-pr.sh --title "fix(...): ... (#<issue>)"
   # Opens PR into main
   ```

4. **Human merges into main with merge commit:**
   - This creates one clean commit on `main` with the version bump.
   - `main` is now tagged with the new version.

5. **Back-merge main into dev:**
   - Human opens a PR `main` → `dev` with title `v<new-version> - Back-merge`.
   - Squash or merge commit, then delete the branch.

## Versioning

Hotfixes are **always patch bumps** (fix → v1.0.Z).

After merge and tag, see `release.md` for the full release process.

## Example

Production bug found in v1.2.3:

```bash
# Create hotfix
.vibe/skills/git/scripts/start-branch.sh hotfix 999 db-connection-leak

# Fix and commit
git commit -m "fix(db): connection pooling memory leak"

# Open PR (to main, not dev!)
.vibe/skills/git/scripts/open-feature-pr.sh --title "fix(db): connection pooling memory leak (#999)"

# Human merges into main
# Version bumped: v1.2.4
# Tag created: v1.2.4

# Back-merge PR opened: main → dev
# Human merges the back-merge
# dev now includes the fix
```

## References

- Branching: `branching.md`
- Feature PR: `feature-pr.md`
- Release: `release.md`
