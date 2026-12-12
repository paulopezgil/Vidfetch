#!/usr/bin/env bash
# Push the current branch and open a PR into dev (or main for hotfix/*).
# Usage: open-feature-pr.sh --title "<conventional title> (#<issue>)" [--summary TEXT] [--evidence TEXT]

set -euo pipefail

usage() {
    cat <<EOF
Usage: open-feature-pr.sh --title "<type>(<scope>): <subject> (#<issue>)" [--summary TEXT] [--evidence TEXT]

Pushes the current branch and opens a PR into dev (feat/*, fix/*) or main (hotfix/*).
The PR body closes the issue and includes the plan from docs/plans/<issue>-*.md if present.

  --title     required; Conventional Commit ending with (#<issue>)
  --summary   what the PR does
  --evidence  test output or other proof that it works

Refuses on main or dev, or with uncommitted changes to tracked files.

Example:
  .vibe/skills/git/scripts/open-feature-pr.sh \\
    --title "feat(auth): add refresh tokens (#123)" \\
    --summary "Adds POST /auth/refresh." --evidence "\$(npm test 2>&1 | tail -20)"
EOF
}

title="" summary="" evidence=""
while [[ $# -gt 0 ]]; do
    case "$1" in
        --title)    title="${2-}"; shift 2 ;;
        --summary)  summary="${2-}"; shift 2 ;;
        --evidence) evidence="${2-}"; shift 2 ;;
        -h|--help)  usage; exit 0 ;;
        *) echo "Error: unknown argument: $1" >&2; usage >&2; exit 1 ;;
    esac
done

if [[ -z "$title" ]]; then
    echo "Error: --title is required" >&2
    usage >&2
    exit 1
fi

if ! [[ "$title" =~ ^(feat|fix|docs|test|refactor|chore|perf|build|ci)(\(.+\))?!?:\ .+\ \(#([0-9]+)\)$ ]]; then
    echo "Error: title must be a Conventional Commit ending with (#<issue>)" >&2
    echo "Expected: <type>(<scope>): <subject> (#<issue>)" >&2
    echo "Got:      $title" >&2
    exit 1
fi
issue="${BASH_REMATCH[3]}"

branch=$(git symbolic-ref --short -q HEAD || true)
if [[ -z "$branch" || "$branch" == "main" || "$branch" == "dev" ]]; then
    echo "Error: cannot open a PR from '${branch:-detached HEAD}'; use start-branch.sh first" >&2
    exit 1
fi

if ! git diff --quiet || ! git diff --cached --quiet; then
    echo "Error: tracked files have uncommitted changes; commit them first" >&2
    exit 1
fi

if [[ "$branch" == hotfix/* ]]; then base="main"; else base="dev"; fi

# Fresh-repo bootstrap: if the base branch is not on the remote yet, target
# the other one instead of failing.
if ! git ls-remote --exit-code --heads origin "$base" >/dev/null 2>&1; then
    fallback="main"; [[ "$base" == "main" ]] && fallback="dev"
    if git ls-remote --exit-code --heads origin "$fallback" >/dev/null 2>&1; then
        echo "Warning: no '$base' on origin yet (fresh repo?); opening the PR into '$fallback' instead" >&2
        base="$fallback"
    fi
fi

shopt -s nullglob
plans=(docs/plans/"${issue}"-*.md)
shopt -u nullglob

body=$(
    echo "Closes #$issue"
    echo
    echo "## Summary"
    echo
    echo "${summary:-_Not provided._}"
    echo
    echo "## Evidence"
    echo
    echo '```'
    echo "${evidence:-Not provided.}"
    echo '```'
    if [[ ${#plans[@]} -gt 0 ]]; then
        echo
        echo "## Plan"
        echo
        echo "<details><summary>${plans[0]}</summary>"
        echo
        cat "${plans[0]}"
        echo
        echo "</details>"
    fi
    echo
    echo "---"
    echo "Opened by an agent. Into dev the main agent merges after human confirmation; other targets are human-only."
)

git push -u origin "$branch"
gh pr create --base "$base" --title "$title" --body "$body"
