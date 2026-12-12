#!/usr/bin/env bash
# Vibe pre_llm / session_end hook. Docs: https://docs.mistral.ai/vibe/code/cli/hooks
#
# pre_tool payloads carry no agent name, so before every model call (pre_llm)
# this records the session's agent name for pre-tool-guard.sh. Subagents get
# their own session_id and are recorded the same way. On session_end it
# forgets the session and prunes records older than a day (subagent sessions
# get no session_end).
# Always passes through (exit 0, empty stdout); logs go to stderr.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/guard.sh
source "$SCRIPT_DIR/lib/guard.sh"

payload=$(cat)
event=$(jq -r '.hook_event_name // empty' <<<"$payload")
session_id=$(jq -r '.session_id // empty' <<<"$payload")

if ! file=$(guard_session_file "$session_id"); then
    echo "session-agent: no usable session_id or state dir" >&2
    exit 0
fi

case "$event" in
    pre_llm|pre_agent)
        agent=$(jq -r '.agent_name // empty' <<<"$payload")
        if [[ -n "$agent" && "$(cat "$file" 2>/dev/null)" != "$agent" ]]; then
            printf '%s\n' "$agent" >"$file.tmp" && mv -f "$file.tmp" "$file"
        fi
        ;;
    session_end)
        rm -f "$file"
        find "$(dirname "$file")" -maxdepth 1 -type f -mmin +1440 -delete 2>/dev/null || true
        ;;
esac
exit 0
