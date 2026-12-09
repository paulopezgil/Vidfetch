#!/usr/bin/env bash
# post_agent hook (match = "librarian"): the Librarian subagent finished its run; clear
# the drift files it consumed from .vibe/knowledge/wiki/.drift/ so
# librarian-drift-enforce.sh stops blocking the main agent. If the librarian run failed,
# the drift is lost — re-derive it by spawning explore again.
# Logs go to stderr; stdout stays empty (accept).

set -euo pipefail

payload=$(cat)
[[ "$(jq -r '.agent_name // empty' <<<"$payload")" == "librarian" ]] || exit 0

cwd=$(jq -r '.cwd // empty' <<<"$payload")
[[ -n "$cwd" ]] || cwd=$PWD
root=$(git -C "$cwd" rev-parse --show-toplevel 2>/dev/null || echo "$cwd")
drift_dir="$root/.vibe/knowledge/wiki/.drift"

if [[ -d "$drift_dir" ]]; then
    find "$drift_dir" -maxdepth 1 -type f -name '*.md' -delete 2>/dev/null || true
    echo "librarian-drift-cleanup: cleared $drift_dir" >&2
fi
exit 0
