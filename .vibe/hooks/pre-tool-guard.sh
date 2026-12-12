#!/usr/bin/env bash
# Vibe pre_tool hook. Docs: https://docs.mistral.ai/vibe/code/cli/hooks
#
# stdin:  JSON with tool_name, tool_input, cwd, session_id, parent_session_id
#         (no agent name; session-agent.sh records it per session on pre_llm)
# allow:  exit 0, empty stdout
# deny:   exit 0, stdout {"decision":"deny","reason":"..."}
# Logs go to stderr only; any other stdout is a hook failure (denied under strict).

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/guard.sh
source "$SCRIPT_DIR/lib/guard.sh"

payload=$(cat)

tool_name=$(jq -r '.tool_name // empty' <<<"$payload")
session_id=$(jq -r '.session_id // empty' <<<"$payload")
parent_id=$(jq -r '.parent_session_id // empty' <<<"$payload")
GUARD_CWD=$(jq -r '.cwd // empty' <<<"$payload")
[[ -n "$GUARD_CWD" ]] || GUARD_CWD=$PWD

# Repository root and current branch of the session's checkout.
GUARD_ROOT=$(git -C "$GUARD_CWD" rev-parse --show-toplevel 2>/dev/null || echo "$GUARD_CWD")
GUARD_BRANCH=$(git -C "$GUARD_ROOT" symbolic-ref --short -q HEAD 2>/dev/null || true)
export GUARD_CWD GUARD_ROOT GUARD_BRANCH

# Subagents have their own session; their parent's agent decides their rules
# when the parent is a restricted agent.
agent=$(guard_read_agent "$session_id")
parent_agent=""
[[ -z "$parent_id" ]] || parent_agent=$(guard_read_agent "$parent_id")
role=$(guard_resolve_role "$agent" "$parent_agent")

# Payloads carry the qualified name (file_system.write_file, process.start);
# the guard works on the names the model sees. search_replace is an alias of edit.
case "$tool_name" in
    process.start) tool=process_start ;;
    file_system.*) tool=${tool_name#file_system.} ;;
    *)             tool=$tool_name ;;
esac
[[ "$tool" != search_replace ]] || tool=edit

case "$tool" in
    write_file|edit)
        arg=$(jq -r '.tool_input.file_path // .tool_input.path // empty' <<<"$payload") ;;
    bash|process_start)
        arg=$(jq -r '.tool_input.command // empty' <<<"$payload") ;;
    *)
        arg="" ;;
esac

decision=$(guard_decide "$role" "$tool" "$arg") || true

if [[ "$decision" == "allow" ]]; then
    exit 0
fi

kind=${decision%%:*}
reason=${decision#*: }
echo "pre-tool-guard: $kind $tool_name for agent '${agent:-?}' (role ${role}): $reason" >&2
# "ask" = not prohibited, but the human must approve (remote operations).
# If the Vibe version does not support "ask" decisions, strict mode fails
# closed and the call is denied.
jq -cn --arg kind "$kind" --arg reason "$reason" '{decision: $kind, reason: $reason}'
exit 0
