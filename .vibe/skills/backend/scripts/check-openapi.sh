#!/usr/bin/env bash
# Validate the OpenAPI spec and flag breaking changes against the base branch.
# Usage: check-openapi.sh [SPEC] [--base REF]

set -euo pipefail

usage() {
    cat <<EOF2
Usage: check-openapi.sh [SPEC] [--base REF]

1. Validates SPEC with Redocly CLI (redocly, or npx @redocly/cli).
2. Compares SPEC with its version on REF using oasdiff and lists breaking
   changes (removed endpoint or field, parameter that became required, ...).

  SPEC    path to the spec; default: the first of openapi.yaml, openapi.yml,
          openapi.json, api/openapi.yaml, docs/openapi.yaml that exists
  --base  ref to compare with; default: origin/main on hotfix/* branches,
          otherwise origin/dev

Exit codes:
  0  valid, and no breaking change (or a breaking change with a new ADR in
     docs/adr/ on this branch; the PR title then needs a '!')
  1  invalid spec, or a breaking change without an ADR
  2  missing tool or bad usage

Example:
  .vibe/skills/backend/scripts/check-openapi.sh openapi.yaml
EOF2
}

spec="" base=""
while [[ $# -gt 0 ]]; do
    case "$1" in
        --base) base="${2-}"; shift 2 ;;
        -h|--help) usage; exit 0 ;;
        -*) echo "Error: unknown option: $1" >&2; usage >&2; exit 2 ;;
        *) spec="$1"; shift ;;
    esac
done

if [[ -z "$spec" ]]; then
    for candidate in openapi.yaml openapi.yml openapi.json api/openapi.yaml docs/openapi.yaml; do
        if [[ -f "$candidate" ]]; then spec="$candidate"; break; fi
    done
fi
if [[ -z "$spec" ]]; then
    echo "No OpenAPI spec found (pass its path as SPEC). Nothing to check."
    exit 0
fi
[[ -f "$spec" ]] || { echo "Error: $spec does not exist" >&2; exit 2; }

if [[ -z "$base" ]]; then
    branch=$(git symbolic-ref --short -q HEAD || true)
    if [[ "$branch" == hotfix/* ]]; then base="origin/main"; else base="origin/dev"; fi
fi

# 1. Validity
echo "== Validating $spec"
if command -v redocly >/dev/null; then
    redocly lint "$spec"
elif command -v npx >/dev/null; then
    npx --yes @redocly/cli lint "$spec"
else
    echo "Error: install Redocly CLI (npm i -g @redocly/cli) to validate the spec" >&2
    exit 2
fi

# 2. Breaking changes
echo "== Breaking changes against $base"
if ! command -v oasdiff >/dev/null; then
    echo "Error: install oasdiff (https://github.com/oasdiff/oasdiff) to check breaking changes" >&2
    exit 2
fi

# Keep the file name so oasdiff sees the same format (.yaml/.json).
tmpdir=$(mktemp -d "${TMPDIR:-/tmp}/openapi-base.XXXXXX")
trap 'rm -rf "$tmpdir"' EXIT
old="$tmpdir/$(basename "$spec")"
if ! git show "$base:$spec" >"$old" 2>/dev/null; then
    echo "$spec does not exist on $base: new spec, no breaking changes possible."
    exit 0
fi

if oasdiff breaking "$old" "$spec" --fail-on ERR; then
    echo "No breaking changes."
    exit 0
fi

adrs=$(git diff --name-only --diff-filter=A "$base...HEAD" -- docs/adr/ 2>/dev/null || true)
if [[ -n "$adrs" ]]; then
    echo
    echo "Breaking change, with a new ADR on this branch:"
    echo "$adrs"
    echo "The PR title must mark it: <type>(<scope>)!: <subject> (#<issue>)"
    exit 0
fi

echo
echo "Breaking change without an ADR. Either make the change backward compatible,"
echo "or (if it is intended) add an ADR in docs/adr/ explaining why and the"
echo "migration path, and use a '!' commit: <type>(<scope>)!: <subject> (#<issue>)"
exit 1
