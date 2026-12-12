#!/usr/bin/env bash
# Set up the host project for the Vibe workflow. Safe to run again; never commits.
# Usage (from the project root): .vibe/skills/init/scripts/init.sh

set -euo pipefail

START_MARKER='<!-- vibe-template:start -->'
END_MARKER='<!-- vibe-template:end -->'

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WORKFLOW="$SCRIPT_DIR/../references/agents-md-workflow.md"

if [[ "${1-}" == "-h" || "${1-}" == "--help" ]]; then
    sed -n '2,3p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
    exit 0
fi

# --- preconditions
toplevel=$(git rev-parse --show-toplevel 2>/dev/null || true)
if [[ -z "$toplevel" || "$(cd "$toplevel" && pwd -P)" != "$(pwd -P)" ]]; then
    echo "Error: run this from the root of a git repository (no repo yet? run .vibe/skills/init/scripts/new-project.sh first)" >&2
    exit 1
fi
if [[ ! -d .vibe ]]; then
    echo "Error: no .vibe/ folder here; copy the template into .vibe/ first" >&2
    exit 1
fi
if [[ ! -f "$WORKFLOW" ]]; then
    echo "Error: missing $WORKFLOW" >&2
    exit 1
fi

changes=()
warnings=()

# --- docs/plans, docs/adr and .vibe/knowledge/{wiki,decisions}
for dir in docs/plans docs/adr .vibe/knowledge/wiki .vibe/knowledge/decisions; do
    if [[ ! -e "$dir/.gitkeep" ]]; then
        mkdir -p "$dir"
        : >"$dir/.gitkeep"
        changes+=("created $dir/.gitkeep")
    fi
done

# --- .gitignore
for line in .vibe/logs/ .vibe/sessions/ .worktrees/; do
    if [[ ! -f .gitignore ]] || ! grep -qxF -- "$line" .gitignore; then
        # Make sure the file ends with a newline before appending.
        if [[ -s .gitignore && -n "$(tail -c 1 .gitignore)" ]]; then
            echo >>.gitignore
        fi
        echo "$line" >>.gitignore
        changes+=("added $line to .gitignore")
    fi
done

# --- AGENTS.md
block=$(printf '%s\n%s\n%s' "$START_MARKER" "$(cat "$WORKFLOW")" "$END_MARKER")
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT

if [[ ! -f AGENTS.md ]]; then
    printf '# AGENTS.md\n\n## Project\n\n<!-- filled in by the init skill -->\n\n%s\n' "$block" >AGENTS.md
    changes+=("created AGENTS.md")
else
    starts=$(grep -cxF -- "$START_MARKER" AGENTS.md || true)
    ends=$(grep -cxF -- "$END_MARKER" AGENTS.md || true)
    if [[ "$starts" -eq 0 && "$ends" -eq 0 ]]; then
        cat AGENTS.md >"$tmp"
        if [[ -s "$tmp" && -n "$(tail -c 1 "$tmp")" ]]; then echo >>"$tmp"; fi
        printf '\n%s\n' "$block" >>"$tmp"
        how="appended the workflow block to AGENTS.md"
    elif [[ "$starts" -eq 1 && "$ends" -eq 1 ]]; then
        start_line=$(grep -nxF -- "$START_MARKER" AGENTS.md | cut -d: -f1)
        end_line=$(grep -nxF -- "$END_MARKER" AGENTS.md | cut -d: -f1)
        if (( start_line > end_line )); then
            echo "Error: AGENTS.md has the end marker before the start marker; fix it by hand" >&2
            exit 1
        fi
        {
            head -n "$((start_line - 1))" AGENTS.md
            printf '%s\n' "$block"
            tail -n "+$((end_line + 1))" AGENTS.md
        } >"$tmp"
        how="updated the workflow block in AGENTS.md"
    else
        echo "Error: AGENTS.md must contain each marker once on its own line ($START_MARKER, $END_MARKER); fix it by hand" >&2
        exit 1
    fi
    if ! cmp -s "$tmp" AGENTS.md; then
        cat "$tmp" >AGENTS.md
        changes+=("$how")
    fi
fi

# --- tools
for tool in jq gh vibe; do
    command -v "$tool" >/dev/null || warnings+=("$tool is not installed")
done
if command -v gh >/dev/null && ! gh auth status >/dev/null 2>&1; then
    warnings+=("gh is not authenticated (run: gh auth login)")
fi

# --- summary
echo "Vibe init"
if [[ ${#changes[@]} -eq 0 ]]; then
    echo "  No changes: already set up."
else
    printf '  - %s\n' "${changes[@]}"
fi
if [[ ${#warnings[@]} -gt 0 ]]; then
    echo
    echo "Warnings:"
    printf '  - %s\n' "${warnings[@]}"
fi
cat <<'EOF'

Nothing was committed.

One-time GitHub setup (by hand, in the repository settings):
  - Protect main and dev: require a pull request with 1 approval and passing CI.
  - Block force pushes and deletions on both.
  - Give agents a token without merge or admin rights.
EOF
