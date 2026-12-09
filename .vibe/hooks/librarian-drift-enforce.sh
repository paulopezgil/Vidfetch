#!/usr/bin/env bash
# post_agent hook (match = "main"): while Explore drift is pending in
# .vibe/knowledge/wiki/.drift/, deny the main agent's final answer and ask it
# to spawn the librarian subagent with those files. Vibe caps post_agent retries
# (3 per turn), so this is a strong nudge, not an absolute guarantee.
# Logs go to stderr; a deny is emitted as JSON on stdout.

set -euo pipefail

payload=$(cat)
agent=$(jq -r '.agent_name // empty' <<<"$payload")
[[ "$agent" == "main" || "$agent" == "default" ]] || exit 0

cwd=$(jq -r '.cwd // empty' <<<"$payload")
[[ -n "$cwd" ]] || cwd=$PWD
root=$(git -C "$cwd" rev-parse --show-toplevel 2>/dev/null || echo "$cwd")
drift_dir="$root/.vibe/knowledge/wiki/.drift"
[[ -d "$drift_dir" ]] || exit 0

mapfile -t pending < <(find "$drift_dir" -maxdepth 1 -type f -name '*.md' | sort)
((${#pending[@]} > 0)) || exit 0

list=$(printf '  - %s\n' "${pending[@]#"$root"/}")
jq -cn --arg list "$list" \
    '{decision: "deny", reason: ("Pending wiki drift in .vibe/knowledge/wiki/.drift/ — spawn the librarian subagent now with these drift files, then end your turn:\n" + $list)}'
exit 0
