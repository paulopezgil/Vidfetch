# Feature PRs

A feature PR is **one Conventional Commit** squashed from multiple commits on the branch, plus evidence that it works.

## Title format

The PR title **becomes the squash commit**, so it must follow Conventional Commits:

```
feat(auth): add refresh tokens (#123)
fix(db): handle null pooling edge case (#456)
```

**Must end with `(#<issue>)`** to link the PR to its issue.

## Opening a PR

```bash
.vibe/skills/git/scripts/open-feature-pr.sh \
  --title "feat(auth): add refresh tokens (#123)" \
  --summary "Adds POST /auth/refresh and token rotation." \
  --evidence "$(npm test 2>&1 | tail -20)"
```

`--title` is required (the script never prompts). The script:

1. Checks the title is a Conventional Commit ending with `(#<issue>)`.
2. Refuses on `main`, `dev`, or with uncommitted changes to tracked files.
3. Runs `git push -u origin <branch>`.
4. Runs `gh pr create --base dev` (or `--base main` for `hotfix/*`), with a body that closes the issue and includes the summary, the evidence, and the plan from `docs/plans/<issue>-*.md` if present.

## PR body

The script builds the body itself (there is no `.github/PULL_REQUEST_TEMPLATE.md`):

````markdown
Closes #123

## Summary

Adds POST /auth/refresh and token rotation.

## Evidence

```
✓ POST /auth/refresh returns new token
✓ Old token no longer works after refresh
12 passed, 0 failed
```

## Plan

<details><summary>docs/plans/123-add-refresh-tokens.md</summary>
...the plan file...
</details>

---
Opened by an agent. Into dev the main agent merges after human confirmation; other targets are human-only.
````

What goes into `--evidence` is described in the dev-loop skill (`references/verification.md`).

## Merge strategy

**Squash merge**, which combines all commits on the branch into one:

```
Before merge (branch):
  feat(auth): add refresh endpoint
  feat(auth): add token rotation
  docs(auth): update API guide
  fix(auth): handle edge case

After merge (dev):
  feat(auth): add refresh tokens (#123)  ← one squashed commit
```

The squash commit's message is the PR title.

## Breaking changes

If your PR has a breaking change, end the title with `!`:

```
feat(auth)!: change token signing algorithm (#123)
```

This signals a major version bump when releasing.

## References

- Branches: `branching.md`
- Commits: `commits.md`
- Script: `scripts/open-feature-pr.sh`
- Hotfix: `hotfix.md`
