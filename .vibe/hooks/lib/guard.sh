#!/usr/bin/env bash
# Role-based guard logic, independent of Vibe I/O.
# Sourced by hooks/pre-tool-guard.sh and hooks/session-agent.sh.
#
#   guard_resolve_role <own_agent> <parent_agent>   -> prints a role
#   guard_decide <role> <tool> <arg>                -> prints "allow" or "deny: <reason>"
#
# Env (set by pre-tool-guard.sh from the payload):
#   GUARD_CWD     session cwd, for relative paths
#   GUARD_ROOT    git toplevel of GUARD_CWD (the boundary)
#   GUARD_BRANCH  current branch of GUARD_ROOT ("" if detached)
#
# Shell matching is best effort and can be bypassed (sh -c, git aliases,
# scripts). Branch protection on main/dev is the real control.

# Agents with rules in this file. "default" is the plain `vibe` session: the
# single user-facing agent, limited to docs/ writes, read-only commands, gh
# issue/PR comments, and spawning Builders as separate processes.
GUARD_RESTRICTED_AGENTS=(default planner builder reviewer explore librarian)
# Agents the guard lets through unchanged. None by default; edit this list to
# allow your own agents. Any agent not listed here or above is denied the
# guarded tools.
GUARD_UNRESTRICTED_AGENTS=()

S='[[:space:]]'
# "git", optionally with -C <dir> / -c <k=v> options, then whitespace
GIT="(^|[^[:alnum:]_.-])git(${S}+-[Cc]${S}*[^[:space:]]+)*${S}+"
# The main agent (role "default") owns this branch on the remote via PR merges
# only: it may run gh pr merge <n> (each merge still asks the human via "ask").
# Direct pushes to it are denied for every role — every change to it must
# arrive as a PR. Override per project, e.g. GUARD_AGENT_OWNED_BRANCH=develop.
GUARD_AGENT_OWNED_BRANCH="${GUARD_AGENT_OWNED_BRANCH:-dev}"
# Branches no agent may ever move on the remote (direct push or PR merge), not
# even the main agent. Override per project, e.g.
# GUARD_PROTECTED_BRANCHES='^(main|prod|staging|uat)$'.
GUARD_PROTECTED_BRANCHES="${GUARD_PROTECTED_BRANCHES:-^(main|prod|staging|uat)$}"
START_BRANCH='.vibe/skills/git/scripts/start-branch.sh <feat|fix|hotfix> <issue> <slug>'

_allow() { echo "allow"; return 0; }
_deny()  { echo "deny: $1"; return 1; }
# "ask" is for remote operations: not prohibited, but a human must approve.
_ask()   { echo "ask: $1"; return 2; }
_in()    { local x="$1" a; shift; for a in "$@"; do [[ "$a" == "$x" ]] && return 0; done; return 1; }
_lower() { printf '%s' "$1" | tr '[:upper:]' '[:lower:]'; }

# ---------------------------------------------------------------- session state

# Per-session agent record, private to this user.
guard_state_dir() {
    local dir="${XDG_RUNTIME_DIR:-${TMPDIR:-/tmp}}/vibe-guard-$(id -u)"
    mkdir -p -m 700 "$dir" 2>/dev/null || return 1
    [[ -d "$dir" && ! -L "$dir" && -O "$dir" ]] || return 1
    echo "$dir"
}

guard_session_file() {
    local sid="$1" dir
    [[ "$sid" =~ ^[A-Za-z0-9._-]+$ ]] || return 1
    dir=$(guard_state_dir) || return 1
    echo "$dir/$sid"
}

guard_read_agent() {
    local file
    if file=$(guard_session_file "$1") && [[ -f "$file" ]]; then
        cat "$file"
    fi
}

# ---------------------------------------------------------------- roles

# A restricted agent keeps its own rules. Anything else running under a
# restricted parent (a subagent) inherits the parent's rules. Otherwise only
# agents named in GUARD_UNRESTRICTED_AGENTS are let through.
guard_resolve_role() {
    local own="$1" parent="$2"
    if _in "$own" "${GUARD_RESTRICTED_AGENTS[@]}"; then echo "$own"; return; fi
    if _in "$parent" "${GUARD_RESTRICTED_AGENTS[@]}"; then echo "$parent"; return; fi
    if [[ -n "$own" ]]; then
        if _in "$own" "${GUARD_UNRESTRICTED_AGENTS[@]}"; then echo unrestricted; else echo "unknown:$own"; fi
        return
    fi
    if [[ -n "$parent" ]] && _in "$parent" "${GUARD_UNRESTRICTED_AGENTS[@]}"; then echo unrestricted; return; fi
    echo "unknown:"
}

guard_decide() {
    local role="$1" tool="$2" arg="$3"

    case "$tool" in
        write_file|edit|bash|process_start) ;;
        *) _allow; return 0 ;;
    esac

    case "$role" in
        default|planner|builder|reviewer|explore|librarian) ;;
        unrestricted) _allow; return 0 ;;
        unknown:)
            _deny "no agent recorded for this session (the pre_llm hook did not run); check .vibe/hooks.toml"; return 1 ;;
        *)
            _deny "agent '${role#unknown:}' is not known to the guard; add it to GUARD_UNRESTRICTED_AGENTS in .vibe/hooks/lib/guard.sh"; return 1 ;;
    esac

    # Background processes accept input later (process_write), which the guard
    # can't check; every role except builder and default gets one-shot bash
    # only. Builder and default get full local process_start (their shell
    # guard still asks for remote operations).
    if [[ "$tool" == process_start && "$role" != builder && "$role" != default ]]; then
        _deny "the $role cannot start background processes; use bash"; return 1
    fi

    case "$tool" in
        write_file|edit)    "_guard_${role}_write" "$arg" ;;
        bash|process_start) "_guard_${role}_shell" "$arg" "$role" ;;
    esac
}

# ---------------------------------------------------------------- paths

_root() { local r="${GUARD_ROOT:-${GUARD_CWD:-$PWD}}"; echo "${r%/}"; }

# Absolute form of a path, without resolving symlinks or requiring it to exist.
_abs_path() {
    local path="$1"
    [[ "$path" == /* ]] || path="${GUARD_CWD:-$PWD}/$path"
    echo "$path"
}

_has_dotdot() { [[ "$1" =~ (^|/)\.\.(/|$) ]]; }

# .github/workflows/ at the repository root: the one part of .github/ agents
# may write, so CI can be authored in a fresh repo and the "passing CI" gate
# can exist at all. Nested .github/ folders (pkg/.github/...) are not exempt.
_is_ci_workflow_rel() { [[ "$(_lower "$1")" =~ ^\.github/workflows(/|$) ]]; }

# The sealed part of .vibe/ is not the whole folder, only the code that decides
# the guard's own enforcement: hooks/ (the rules), hooks.toml (their wiring —
# removing one block disables the guard) and config.toml (auto-approve,
# outside_workdir, MCP servers). Everything else under .vibe/ (agents, prompts,
# skills, knowledge, README) is project config, so every agent may read and
# write it. Deliberate consequence: .vibe/skills/**/scripts/ is writable and the
# shell check exempts skill scripts by path, so an agent can change what such a
# script does without the guard ever seeing the commands it runs. Branch
# protection on the remote is what still holds in that case.
#
# .vibe itself (the folder, not the tree) is sealed as well: deleting or moving
# it would take hooks/ with it.

# A sealed path mentioned anywhere in a shell command string, any case (macOS
# file systems are case-insensitive, so .VIBE/ is the same folder). .github/ is
# sealed as a whole; only .github/workflows/ writes are exempt (see below).
_touches_sealed() {
    local l; l=$(_lower "$1")
    [[ "$l" =~ (^|[^[:alnum:]_-])\.github(/|[[:space:]]|$) ]] && return 0
    [[ "$l" =~ (^|[^[:alnum:]_-])\.vibe([[:space:]]|$) ]] && return 0
    [[ "$l" =~ (^|[^[:alnum:]_-])\.vibe/hooks(/|\.toml|[[:space:]]|$) ]] && return 0
    [[ "$l" =~ (^|[^[:alnum:]_-])\.vibe/config\.toml([[:space:]]|$) ]] && return 0
    return 1
}

# A shell command whose only sealed mention is .github/workflows/ may write
# there; other .vibe//.github/ writes stay denied. Best effort like the rest of
# the shell matching.
_ci_workflow_write() {
    local l; l=$(_lower "$1")
    [[ "$l" =~ (^|[^[:alnum:]_-])\.github/workflows(/|[[:space:]]|$) ]] || return 1
    _touches_sealed "${l//.github\/workflows/}" && return 1
    return 0
}

# True when the command can modify files: a redirect (>, >>) or a
# file-mutating command. fd duplications (2>&1, &>) do not create files.
# A bare mention of .vibe/ or .github/ (cd .vibe, echo "...", a commit
# message) carries no write signal and is not a change.
_config_write_signal() {
    local lcmd
    lcmd=$(_lower "$1")
    lcmd="${lcmd//2>&1/}"; lcmd="${lcmd//1>&2/}"; lcmd="${lcmd//&>>/}"; lcmd="${lcmd//&>/}"
    [[ "$lcmd" == *'>'* ]] && return 0
    [[ "$lcmd" =~ (^|[^[:alnum:]_.-])(cp|mv|rm|rmdir|ln|touch|mkdir|tee|install|rsync|truncate|chmod|chown|chgrp|dd|sed|find|xargs|perl|python[0-9]*|node|ruby|php|bash|sh)([[:space:]]|$) ]] && return 0
    [[ "$lcmd" =~ ${GIT}(checkout|restore|clean|stash)([[:space:]]|-) ]] && return 0
    return 1
}

# ---------------------------------------------------------------- writes

_guard_explore_write() { _deny "Explore is read-only"; }

_guard_reviewer_write() { _deny "the reviewer is read-only"; }

_guard_librarian_write() {
    local path="$1" abs root
    [[ -n "$path" ]] || { _deny "no file path in tool input"; return 1; }
    _has_dotdot "$path" && { _deny "write paths must not contain '..'"; return 1; }
    abs=$(_abs_path "$path"); root=$(_root)
    # The knowledge base in .vibe/knowledge/ is open to every agent.
    if [[ "$abs" == "$root/.vibe/knowledge/"* ]]; then
        _allow; return 0
    fi
    _deny "the librarian agent can only write under .vibe/knowledge/"
}

_guard_planner_write() {
    local path="$1" abs root
    [[ -n "$path" ]] || { _deny "no file path in tool input"; return 1; }
    _has_dotdot "$path" && { _deny "write paths must not contain '..'"; return 1; }
    abs=$(_abs_path "$path"); root=$(_root)
    if [[ "$abs" == "$root/docs/plans/"* || "$abs" == "$root/docs/adr/"* ]]; then
        _allow; return 0
    fi
    if [[ "$abs" == "$root/.vibe/knowledge/"* ]]; then
        _allow; return 0
    fi
    _deny "the planner can only write under docs/plans/, docs/adr/ and .vibe/knowledge/"
}

# The default agent (plain `vibe`) is the single user-facing agent. Like the
# builder, it has full LOCAL permissions (any local command, any write in the
# repo except the sealed paths: .vibe/hooks/, .vibe/hooks.toml,
# .vibe/config.toml and .github/); only remote operations ask for human
# approval. The workflow split (default coordinates, builder implements) is
# convention in AGENTS.md, not a hook restriction.
_guard_default_write() { _guard_builder_write "$1"; }

_guard_builder_write() {
    local path="$1" abs root rel
    [[ -n "$path" ]] || { _deny "no file path in tool input"; return 1; }
    _has_dotdot "$path" && { _deny "write paths must not contain '..'"; return 1; }
    abs=$(_abs_path "$path"); root=$(_root)
    if [[ "$abs" != "$root/"* ]]; then
        _deny "the builder can only write inside the repository ($root)"; return 1
    fi
    rel="${abs#"$root"/}"
    if _touches_sealed "$rel" && ! _is_ci_workflow_rel "$rel"; then
        _deny "cannot write $rel: .vibe/hooks/, .vibe/hooks.toml, .vibe/config.toml and .github/ (except .github/workflows/ for CI) are sealed; ask a human"; return 1
    fi
    _allow
}

# ---------------------------------------------------------------- shell

_has_shell_syntax() { [[ "$1" == *[\|\&\;\<\>\`$'\n']* || "$1" == *'$('* ]]; }

# One plain, read-only command. Used by the default agent, planner, reviewer,
# librarian, Explore, and the builder while it is on main or dev.
_guard_readonly_shell() {
    local cmd="$1" who="$2"

    if _has_shell_syntax "$cmd"; then
        _deny "$who commands cannot use pipes, redirects, chaining, or substitution; run one command at a time"
        return 1
    fi

    # Flags that make otherwise read-only commands write, run programs, or read
    # outside the repository.
    local W='(^|[[:space:]])'
    if [[ "$cmd" =~ ${W}(-delete|-exec|-execdir|-ok|-okdir|-fprint|-fprint0|-fprintf|-fls)([[:space:]]|$) ]] \
        || [[ "$cmd" =~ ${W}--(output|pre|no-index)(=|[[:space:]]|$) ]]; then
        _deny "$who commands cannot use flags that write files, run programs, or read outside the repository"
        return 1
    fi

    # git fetch with a refspec (origin dev:dev) moves local branches.
    if [[ "$cmd" =~ ^git${S}+fetch && "$cmd" == *:* ]]; then
        _deny "$who cannot fetch into local branches (no refspecs with ':')"; return 1
    fi

    # Existing paths outside the repository. Non-existent ones (search patterns
    # like /api/users) are fine.
    local tok val root
    local -a toks
    root=$(_root)
    read -ra toks <<<"$cmd"
    for tok in "${toks[@]}"; do
        val="${tok#*=}"; [[ "$tok" == -*=* ]] || val="$tok"
        val="${val#[\"\']}"; val="${val%[\"\']}"
        if _has_dotdot "$val"; then
            _deny "$who commands must not use '..' paths"; return 1
        fi
        [[ "$val" == "~"* ]] && val="$HOME${val#\~}"
        if [[ "$val" == /* && "$val" != "$root" && "$val" != "$root/"* && -e "$val" ]]; then
            _deny "$who commands cannot read outside the repository ($val)"; return 1
        fi
    done

    local allowed=(
        "^git${S}+(status|log|diff|show|fetch)(${S}|$)"
        "^git${S}+worktree${S}+list(${S}|$)"
        "^git${S}+branch(${S}+(-a|-r|-v|-vv|--all|--remotes|--list|--show-current|--verbose))*${S}*$"
        "^(ls|cat|head|tail|wc|rg|grep|find)(${S}|$)"
        "^gh${S}+(issue|pr)${S}+(view|list|comment)(${S}|$)"
    )
    local pattern
    for pattern in "${allowed[@]}"; do
        if [[ "$cmd" =~ $pattern ]]; then _allow; return 0; fi
    done
    _deny "$who command not in the read-only allowlist (git status/log/diff/show/fetch/branch, git worktree list, ls, cat, head, tail, wc, rg, grep, find, gh issue|pr view|list)"
}

# The default agent's shell is the builder's: full local permissions. Remote
# rules: pushing feature branches and opening PRs to any base is allowed; the
# main agent additionally owns GUARD_AGENT_OWNED_BRANCH (default dev) on the
# remote via PR merges only — each gh pr merge asks the human to confirm the
# PR targets dev. Direct pushes to dev, pushes that could move
# a protected branch, remote branch deletions, and force-pushes are denied;
# destructive gh calls (pr close/lock, mutating gh api) ask for human approval. This includes
# `vibe --agent builder "..."` and the init / spawn-builder scripts —
# all local. Builders are still separate processes, never agents_spawn children,
# so their session records itself as builder.
_guard_default_shell() { _guard_builder_shell "$1" "default"; }

_guard_planner_shell() { _guard_readonly_shell "$1" "planner"; }
_guard_reviewer_shell() { _guard_readonly_shell "$1" "reviewer"; }
_guard_librarian_shell() { _guard_readonly_shell "$1" "librarian"; }
_guard_explore_shell() { _guard_readonly_shell "$1" "Explore"; }

# A call to one of the skills' scripts: .vibe/skills/<skill>/scripts/<name>.sh
_SKILL_SCRIPT_RE="^((bash|sh)${S}+)?(\./)?\.vibe/skills/[a-z0-9_-]+/scripts/[a-z0-9_-]+\.sh(${S}|$)"

_branch_protected() { [[ "$1" =~ ${GUARD_PROTECTED_BRANCHES} ]]; }
_branch_agent_owned() { [[ "$1" == "$GUARD_AGENT_OWNED_BRANCH" ]]; }

# Prints the remote branch names a git push would delete (--delete <b> / -D <b>
# or :<b> refspecs), one per line; prints nothing when the push deletes nothing.
_push_deleted_branches() {
    local cmd="$1" tok t b prev_del=0
    local -a toks args=()
    read -ra toks <<<"$cmd"
    local i=0 n=${#toks[@]} seen=0
    while (( i < n )); do
        if [[ "${toks[i]}" == "git" ]]; then
            while (( i + 1 < n )); do
                case "${toks[i+1]}" in
                    -C|-c) i=$((i + 2)); continue ;;
                    -*)    i=$((i + 1)); continue ;;
                esac
                break
            done
            if [[ "${toks[i+1]:-}" == "push" ]]; then
                args=("${toks[@]:i+2}")
                seen=1
                break
            fi
        fi
        i=$((i + 1))
    done
    (( seen )) || return 0
    for t in "${args[@]}"; do
        if [[ "$t" == "--delete" || "$t" == "-D" ]]; then prev_del=1; continue; fi
        if [[ "$t" == :* ]]; then
            b="${t#:}"; b="${b#+}"
            [[ "$b" == refs/heads/* ]] && b="${b#refs/heads/}"
            echo "$b"; prev_del=0; continue
        fi
        if [[ $prev_del == 1 && "$t" != -* ]]; then echo "$t"; continue; fi
        prev_del=0
    done
    return 0
}

# True when a git push could move a protected branch or the agent-owned branch
# on the remote, delete a remote branch, or force-push. No role may push those:
# the agent-owned branch is reachable only via a PR merge. Feature branches are
# freely pushable by builder and default. Best effort like the
# rest of the shell matching (git aliases, sh -c bypass it); branch protection
# on the protected branches is the real control.
_push_hits_protected() {
    local cmd="$1" tok t b
    local -a toks args=()
    read -ra toks <<<"$cmd"
    # find the push subcommand (skip git global options like -C <dir>)
    local i=0 n=${#toks[@]} seen=0
    while (( i < n )); do
        if [[ "${toks[i]}" == "git" ]]; then
            while (( i + 1 < n )); do
                case "${toks[i+1]}" in
                    -C|-c) i=$((i + 2)); continue ;;
                    -*)    i=$((i + 1)); continue ;;
                esac
                break
            done
            if [[ "${toks[i+1]:-}" == "push" ]]; then
                args=("${toks[@]:i+2}")
                seen=1
                break
            fi
        fi
        i=$((i + 1))
    done
    (( seen )) || return 1
    local nonopts=0
    for t in "${args[@]}"; do
        case "$t" in
            --force*|--all|--mirror|-f|-[a-z]*f*) return 0 ;;  # --force*, -f, combined short flags like -uf
        esac
        [[ "$t" == :* ]] && return 0  # remote branch deletion, e.g. git push origin :dev
        b="$t"
        b="${b#+}"
        [[ "$b" == refs/heads/* ]] && b="${b#refs/heads/}"
        [[ "$b" == *:* ]] && b="${b#*:}"
        if _branch_protected "$b" || _branch_agent_owned "$b"; then return 0; fi
        [[ "$t" == -* ]] || nonopts=$((nonopts + 1))
    done
    # bare "git push [remote]" pushes the current branch
    if (( nonopts <= 1 )); then
        local cur="${GUARD_BRANCH:-}"
        if [[ -n "$cur" ]]; then
            if _branch_protected "$cur" || _branch_agent_owned "$cur"; then return 0; fi
        fi
    fi
    return 1
}

_guard_builder_shell() {
    local cmd="$1" role="${2:-builder}" lcmd
    lcmd=$(_lower "$cmd")

    # Skill scripts, as long as nothing else in the command touches a sealed
    # path.
    # A single leading "cd <dir> && " is tolerated (agents often run scripts that
    # way); anything after the script still counts. This only exempts the command
    # from the sealed-path check below; the remote checks still run on the whole
    # command. (Shell syntax stays allowed here: open-feature-pr.sh takes
    # --evidence "$(npm test 2>&1 | tail)".)
    local is_script=0 bare="$cmd"
    local cd_re="^cd${S}+[^;&|]+${S}*&&${S}*(.*)$"
    if [[ "$bare" =~ $cd_re ]]; then
        bare="${BASH_REMATCH[1]}"
    fi
    if [[ "$bare" =~ $_SKILL_SCRIPT_RE ]]; then
        local rest="${bare#"${BASH_REMATCH[0]}"}"
        _touches_sealed "$rest" || is_script=1
    fi

    # Read-only commands may mention sealed paths (ls, cat, rg over them are
    # safe) — allow them explicitly before the write check below.
    if _guard_readonly_shell "$cmd" "builder" >/dev/null; then
        _allow; return 0
    fi

    # Sealed paths through the shell (cp, sed -i, mv, echo > ...): deny only
    # commands that both mention them and can write; a bare mention (cd .vibe,
    # echo, a commit message) is allowed. Writing CI under .github/workflows/
    # is allowed so a fresh repo can get a passing-CI gate.
    if (( ! is_script )) && _touches_sealed "$cmd" && _config_write_signal "$cmd" && ! _ci_workflow_write "$cmd"; then
        _deny "cannot change .vibe/hooks/, .vibe/hooks.toml, .vibe/config.toml or .github/ (except .github/workflows/ for CI) through the shell; use write_file/edit, otherwise ask a human"; return 1
    fi

    # Remote operations. Local git (commit, merge, branch, even on protected
    # branches locally) is fully allowed. Pushing feature branches and opening
    # PRs to any base is allowed. Pushes that could move a protected branch or
    # the agent-owned branch (dev — reachable only via a PR merge), delete a
    # remote branch, or force-push are denied for every role.
    if [[ "$cmd" =~ ${GIT}push(${S}|$) ]]; then
        # Deleting remote branches: never protected/agent-owned ones; deleting
        # merged sub-branches of the agent-owned branch is a main-agent-only
        # capability and always asks the human first (never automatic).
        local -a dels
        mapfile -t dels < <(_push_deleted_branches "$cmd")
        if ((${#dels[@]} > 0)); then
            local d bad=0
            for d in "${dels[@]}"; do
                if _branch_protected "$d" || _branch_agent_owned "$d"; then bad=1; fi
            done
            if (( bad )); then
                _deny "deleting a protected or agent-owned remote branch (${GUARD_AGENT_OWNED_BRANCH}) is denied"; return 1
            fi
            if [[ "$role" == "default" ]]; then
                _ask "delete remote branch(es) ${dels[*]} — only merged sub-branches of ${GUARD_AGENT_OWNED_BRANCH}; human approval required"; return 2
            fi
            _deny "only the main agent may delete remote sub-branches, and only with human approval"; return 1
        fi
        if _push_hits_protected "$cmd"; then
            _deny "git push that could move a protected branch or ${GUARD_AGENT_OWNED_BRANCH}, delete a remote branch, or force-push is denied; push feature branches and open PRs instead"; return 1
        fi
        _allow; return 0
    fi
    if [[ "$lcmd" =~ (^|[^[:alnum:]_.-])gh${S}+api(${S}|$) ]]; then
        if [[ "$lcmd" =~ (^|[[:space:]])-x${S}*(post|put|patch|delete)([[:space:]]|$) ]] \
            || [[ "$lcmd" =~ --method(=|[[:space:]])(post|put|patch|delete)([[:space:]]|$) ]] \
            || [[ "$lcmd" =~ merge|protection|rulesets ]]; then
            _ask "gh api write/merge/protection call — remote change, human approval required"; return 2
        fi
    fi
    if [[ "$lcmd" =~ (^|[^[:alnum:]_.-])gh${S}+pr${S}+merge(${S}|$) ]]; then
        # gh pr merge has no --base flag: a PR's base is fixed when the PR is
        # created (gh pr create --base <branch>), so the guard cannot read the
        # merge target from the command line. It gates the merge instead: only
        # the main agent may merge, every merge asks the human, and the paths
        # that would merge unattended or bypass protection are denied.
        if [[ "$lcmd" =~ (^|[[:space:]])(--help|-h)([[:space:]]|$) ]]; then
            _allow; return 0
        fi
        if [[ "$lcmd" =~ (^|[[:space:]])(--admin|--auto)(=|[[:space:]]|$) ]]; then
            _deny "agents may not merge with --admin or --auto: one bypasses branch protection, the other merges later with nobody watching"; return 1
        fi
        if [[ "$lcmd" =~ (^|[[:space:]])--base(=|[[:space:]]|$) ]]; then
            _deny "gh pr merge has no --base flag (a PR's base is fixed at creation); merge with 'gh pr merge <n> --squash' and check the PR targets $GUARD_AGENT_OWNED_BRANCH"; return 1
        fi
        if [[ "$role" == "default" ]]; then
            _ask "gh pr merge — human approval required; confirm the PR targets $GUARD_AGENT_OWNED_BRANCH (not a protected branch) and show the human a short bulleted PR summary first"; return 2
        fi
        _deny "only the main agent may merge PRs, and only PRs that target $GUARD_AGENT_OWNED_BRANCH; builders never merge"; return 1
    fi
    if [[ "$lcmd" =~ (^|[^[:alnum:]_.-])gh${S}+pr${S}+edit([[:space:]]|$) && "$lcmd" =~ (^|[[:space:]])--base(=|[[:space:]]|$) ]]; then
        _deny "agents may not retarget a PR's base branch; open the PR against the branch it belongs to ($GUARD_AGENT_OWNED_BRANCH)"; return 1
    fi
    if [[ "$lcmd" =~ (^|[^[:alnum:]_.-])gh${S}+pr${S}+(close|lock)(${S}|$) ]]; then
        _ask "gh pr close/lock — remote change, human approval required"; return 2
    fi
    if [[ "$lcmd" =~ (^|[^[:alnum:]_.-])gh${S}+issue${S}+close(${S}|$) ]]; then
        _ask "gh issue close — remote change, human approval required"; return 2
    fi

    _allow
}
