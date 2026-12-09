#!/usr/bin/env bash
# Run Squawk on the SQL migration files this branch adds.
# Usage: lint-migrations.sh [--base REF] [FILE...]

set -euo pipefail

usage() {
    cat <<EOF2
Usage: lint-migrations.sh [--base REF] [FILE...]

Runs Squawk (https://squawkhq.com) on new SQL migrations to catch changes that
lock or break a live Postgres database, such as CREATE INDEX without
CONCURRENTLY, or adding a NOT NULL column in a way that rewrites the table.

Without FILE arguments it lints every .sql file under a migrations/ folder
that is new on this branch (compared with REF) or still untracked.

  --base  ref to compare with; default: origin/main on hotfix/* branches,
          otherwise origin/dev

Exit codes: 0 no problems (or no new migrations), 1 Squawk found problems,
2 missing tool or bad usage.

Example:
  .vibe/skills/database/scripts/lint-migrations.sh
EOF2
}

base=""
files=()
while [[ $# -gt 0 ]]; do
    case "$1" in
        --base) base="${2-}"; shift 2 ;;
        -h|--help) usage; exit 0 ;;
        -*) echo "Error: unknown option: $1" >&2; usage >&2; exit 2 ;;
        *) files+=("$1"); shift ;;
    esac
done

if [[ ${#files[@]} -eq 0 ]]; then
    if [[ -z "$base" ]]; then
        branch=$(git symbolic-ref --short -q HEAD || true)
        if [[ "$branch" == hotfix/* ]]; then base="origin/main"; else base="origin/dev"; fi
    fi
    while IFS= read -r f; do
        [[ "$f" == *migrations/*.sql && -f "$f" ]] && files+=("$f")
    done < <(
        git diff --name-only --diff-filter=A "$base...HEAD" -- '*.sql'
        git ls-files --others --exclude-standard -- '*.sql'
    )
fi

if [[ ${#files[@]} -eq 0 ]]; then
    echo "No new migration files. Nothing to lint."
    exit 0
fi

echo "== Squawk: ${files[*]}"
if command -v squawk >/dev/null; then
    squawk "${files[@]}" || exit 1
elif command -v npx >/dev/null; then
    npx --yes squawk-cli "${files[@]}" || exit 1
else
    echo "Error: install Squawk (npm i -g squawk-cli, or pip install squawk-cli)" >&2
    exit 2
fi
echo "No problems found."
