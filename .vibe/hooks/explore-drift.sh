#!/usr/bin/env bash
# post_agent hook (match = "explore"): capture the "wiki drift" section of an
# Explore answer into .vibe/knowledge/wiki/.drift/ so the main agent is forced
# to hand it to the Wiki subagent (wiki-drift-enforce.sh). Passthrough when the
# answer has no drift section. Logs go to stderr; stdout stays empty (accept).

set -euo pipefail

payload=$(cat)
[[ "$(jq -r '.agent_name // empty' <<<"$payload")" == "explore" ]] || exit 0

response=$(jq -r '.response_text // empty' <<<"$payload")
section=$(awk 'tolower($0) ~ /wiki drift/ {found=1} found {print}' <<<"$response")
[[ -n "$section" ]] || exit 0

cwd=$(jq -r '.cwd // empty' <<<"$payload")
[[ -n "$cwd" ]] || cwd=$PWD
root=$(git -C "$cwd" rev-parse --show-toplevel 2>/dev/null || echo "$cwd")
drift_dir="$root/.vibe/knowledge/wiki/.drift"

mkdir -p "$drift_dir"
sid=$(jq -r '.session_id // "unknown"' <<<"$payload" | tr -c 'A-Za-z0-9._-' '_')
file="$drift_dir/$(date +%Y%m%d-%H%M%S)-$sid.md"
{
    echo "# Wiki drift reported by Explore (session $sid, $(date -u +%Y-%m-%dT%H:%M:%SZ))"
    echo
    printf '%s\n' "$section"
} >"$file"
echo "explore-drift: captured drift to ${file#"$root"/}" >&2
exit 0
