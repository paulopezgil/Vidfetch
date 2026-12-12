#!/usr/bin/env bash
# Create the working branch for an issue, in the current checkout.
# Usage: start-branch.sh <feat|fix|hotfix> <issue> <slug>

set -euo pipefail

usage() {
    cat <<EOF
Usage: start-branch.sh <feat|fix|hotfix> <issue> <slug>

Creates <type>/<issue>-<slug> from origin/dev (feat, fix) or origin/main (hotfix)
and switches to it. On a fresh repo without origin/dev yet, it falls back to
origin/main, then local main, then the current HEAD (with a warning).
If docs/plans/<issue>-*.md exists and is not committed yet,
it becomes the branch's first commit: docs(plan): <slug> (#<issue>).
Other untracked files come along uncommitted.

  <type>   feat | fix | hotfix
  <issue>  GitHub issue number
  <slug>   kebab-case, at most 5 words, e.g. add-refresh-tokens

Refuses if tracked files have uncommitted changes or the branch already exists.

Example:
  .vibe/skills/git/scripts/start-branch.sh feat 123 add-refresh-tokens
EOF
}

if [[ $# -ne 3 ]]; then
    usage >&2
    exit 1
fi

type="$1" issue="$2" slug="$3"

case "$type" in
    feat|fix) preferred="origin/dev";  alt="origin/main" ;;
    hotfix)   preferred="origin/main"; alt="origin/dev" ;;
    *) echo "Error: type must be feat, fix or hotfix, got: $type" >&2; exit 1 ;;
esac

if ! [[ "$issue" =~ ^[0-9]+$ ]]; then
    echo "Error: <issue> must be a number, got: $issue" >&2
    exit 1
fi

if ! [[ "$slug" =~ ^[a-z0-9]+(-[a-z0-9]+){0,4}$ ]]; then
    echo "Error: <slug> must be kebab-case, at most 5 words, got: $slug" >&2
    exit 1
fi

branch="${type}/${issue}-${slug}"

if ! git diff --quiet || ! git diff --cached --quiet; then
    echo "Error: tracked files have uncommitted changes; commit or stash them first" >&2
    exit 1
fi

if git show-ref --quiet --verify "refs/heads/$branch"; then
    echo "Error: branch $branch already exists locally (git switch $branch to continue it)" >&2
    exit 1
fi

git fetch --quiet origin 2>/dev/null || true

if git show-ref --quiet --verify "refs/remotes/origin/$branch"; then
    echo "Error: branch $branch already exists on origin" >&2
    exit 1
fi

# Fresh-repo bootstrap: fall back instead of failing when the preferred base
# is not on the remote yet.
base="$preferred"
if ! git show-ref --quiet --verify "refs/remotes/$preferred"; then
    if git show-ref --quiet --verify "refs/remotes/$alt"; then
        base="$alt"
    elif git show-ref --quiet --verify "refs/heads/${alt#origin/}"; then
        base="${alt#origin/}"
    else
        base="HEAD"
    fi
    echo "Warning: $preferred not found (fresh repo?); branching from $base instead" >&2
fi

git switch --quiet --no-track -c "$branch" "$base"
echo "On branch $branch (from $base)."

# Commit this issue's plan (only this one) so it lives in the repository.
shopt -s nullglob
plans=(docs/plans/"${issue}"-*.md)
shopt -u nullglob
if [[ ${#plans[@]} -gt 1 ]]; then
    echo "Warning: several plans for #$issue (${plans[*]}); commit the right one yourself." >&2
elif [[ ${#plans[@]} -eq 1 ]] && [[ -n "$(git status --porcelain -- "${plans[0]}")" ]]; then
    git add -- "${plans[0]}"
    git commit --quiet -m "docs(plan): ${slug//-/ } (#$issue)" -- "${plans[0]}"
    echo "Committed ${plans[0]}."
elif [[ ${#plans[@]} -eq 0 ]]; then
    echo "Warning: no plan found at docs/plans/$issue-*.md" >&2
fi
echo "When done: .vibe/skills/git/scripts/open-feature-pr.sh --title \"${type/hotfix/fix}(<scope>): <subject> (#$issue)\""
