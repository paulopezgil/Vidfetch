#!/usr/bin/env bash
# Spawn a Builder agent for one issue in its own worktree under .worktrees/.
# Usage: spawn-builder.sh <feat|fix> <issue> <slug> "<brief>"
#
# From the repo root:
#   1. git worktree add .worktrees/<type>/<issue>-<slug> -b <branch> origin/dev
#   2. if .vibe/ is not tracked (gitignored install), copy it from the main
#      checkout so the worktree has agents, skills and the guard
#   3. run: vibe --agent builder "<brief>" inside the worktree
#
# The pre_tool guard allows the default agent to run exactly this plain call,
# so this script is the only way to spin up a Builder.

set -euo pipefail

usage() {
    cat <<EOF
Usage: spawn-builder.sh <feat|fix> <issue> <slug> "<brief>"

Creates worktree .worktrees/<type>/<issue>-<slug> with branch
<type>/<issue>-<slug> cut from origin/dev, makes sure the worktree has .vibe/
(copies it from the main checkout when .vibe/ is gitignored), then runs
vibe --agent builder "<brief>" inside the worktree.

  <type>   feat | fix
  <issue>  GitHub issue number
  <slug>   kebab-case, at most 5 words, e.g. add-refresh-tokens
  <brief>  the task brief for the builder (quoted)

Refuses if the branch or the worktree already exists.
Clean up after merge with: git worktree remove .worktrees/<type>/<issue>-<slug>

Example:
  .vibe/skills/git/scripts/spawn-builder.sh feat 123 add-refresh-tokens "Implement issue #123 per docs/plans/123-add-refresh-tokens.md"
EOF
}

if [[ $# -ne 4 ]]; then
    usage >&2
    exit 1
fi

type="$1" issue="$2" slug="$3" brief="$4"

case "$type" in
    feat|fix) : ;;
    *) echo "Error: type must be feat or fix, got: $type" >&2; exit 1 ;;
esac
[[ "$issue" =~ ^[0-9]+$ ]] || { echo "Error: <issue> must be a number, got: $issue" >&2; exit 1; }
[[ "$slug" =~ ^[a-z0-9]+(-[a-z0-9]+){0,4}$ ]] || { echo "Error: <slug> must be kebab-case, at most 5 words, got: $slug" >&2; exit 1; }
[[ -n "$brief" ]] || { echo "Error: <brief> must not be empty" >&2; exit 1; }

root=$(git rev-parse --show-toplevel)
branch="${type}/${issue}-${slug}"
wt="$root/.worktrees/$branch"

if git rev-parse --verify --quiet "refs/heads/$branch" >/dev/null; then
    echo "Error: branch $branch already exists" >&2; exit 1
fi
if [[ -e "$wt" ]]; then
    echo "Error: worktree $wt already exists" >&2; exit 1
fi

mkdir -p "$root/.worktrees"
# keep worktrees out of the repo even if init.sh has not run yet
if [[ -f "$root/.gitignore" ]]; then
    grep -qxF '.worktrees/' "$root/.gitignore" || echo '.worktrees/' >>"$root/.gitignore"
else
    echo '.worktrees/' >"$root/.gitignore"
fi

# Fresh-repo bootstrap: fall back instead of failing when origin/dev is not
# on the remote yet.
base="origin/dev"
git -C "$root" fetch --quiet origin 2>/dev/null || true
if ! git -C "$root" show-ref --quiet --verify refs/remotes/origin/dev; then
    if git -C "$root" show-ref --quiet --verify refs/remotes/origin/main; then
        base="origin/main"
    elif git -C "$root" show-ref --quiet --verify refs/heads/main; then
        base="main"
    else
        base="HEAD"
    fi
    echo "Warning: origin/dev not found (fresh repo?); cutting $branch from $base instead" >&2
fi

git -C "$root" worktree add "$wt" -b "$branch" "$base"

if [[ ! -d "$wt/.vibe" && -d "$root/.vibe" ]]; then
    cp -r "$root/.vibe" "$wt/.vibe"
    rm -rf "$wt/.vibe/.git"
fi

echo "Worktree ready: $wt (branch $branch from origin/dev)"
cd "$wt"
exec vibe --agent builder "$brief"
