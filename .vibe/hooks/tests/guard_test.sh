#!/usr/bin/env bash
# Regression tests for the guard. No Vibe needed.
# Run from anywhere: bash .vibe/hooks/tests/guard_test.sh

set -uo pipefail

HOOKS="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=../lib/guard.sh
source "$HOOKS/lib/guard.sh"

pass=0 fail=0
check() {  # check <allow|deny> <role> <tool> <arg>
    local want="$1" got
    got=$(guard_decide "$2" "$3" "$4") || true
    got=${got%%:*}
    if [[ "$got" == "$want" ]]; then
        pass=$((pass + 1))
    else
        fail=$((fail + 1))
        printf 'FAIL  want %-5s got %-5s  %-8s %-10s %s\n' "$want" "$got" "$2" "$3" "$4"
    fi
}
role() {  # role <expected> <own> <parent>
    local got
    got=$(guard_resolve_role "$2" "$3")
    if [[ "$got" == "$1" ]]; then pass=$((pass + 1)); else
        fail=$((fail + 1)); echo "FAIL  role('$2','$3') = '$got', want '$1'"; fi
}

# ---- roles
role explore      explore  ""
role planner      ""       planner
role default      default  ""
role default      ""       default
role default      default  builder
role reviewer     reviewer builder
role reviewer     reviewer ""
role reviewer     reviewer default
role librarian         librarian     ""
role librarian         librarian     default
role explore      explore  builder
role "unknown:"   ""       ""
role "unknown:foo" foo     ""

export GUARD_ROOT=/nonexistent/repo GUARD_CWD=/nonexistent/repo

# ---- any role: unguarded tools pass
check allow "unknown:" read_file "x"
check deny  "unknown:" bash "ls"
check deny  "unknown:reviewer" write_file "src/a.ts"
check deny  "unknown:foo" bash "rm -rf src"

# ---- planner
export GUARD_BRANCH=dev
check allow planner write_file "docs/plans/1-x.md"
check allow planner write_file ".vibe/knowledge/wiki/x.md"
check allow planner edit "/nonexistent/repo/docs/adr/0001-x.md"
check deny  planner write_file "src/a.py"
check deny  planner write_file "docs/plans/../../x"
check allow planner bash "git status"
check allow planner bash "rg -n refresh src"
check allow planner bash "rg /api/users src"
check allow planner bash "git fetch origin"
check allow planner bash "gh issue view 123"
check deny  planner bash "cat /etc/passwd"
check deny  planner bash "ls ~"
check deny  planner bash "git diff --no-index /etc/passwd x"
check deny  planner bash "git fetch origin dev:dev"
check deny  planner bash "cat ../secret"
check deny  planner bash "ls | cat"
check deny  planner bash "git status && rm x"
check deny  planner bash "git checkout -b x"
check deny  planner bash "git branch newbranch"
check deny  planner bash "find . -fprintf out %p"
check deny  planner bash "rg --pre sh x"
check deny  planner process_start "git status"

# ---- default (the plain `vibe` session: full LOCAL permissions like the
# builder; remote operations ask for human approval; PRs are fine)
export GUARD_BRANCH=dev
check allow default write_file "docs/plans/1-x.md"
check allow default write_file "src/a.py"
check allow default write_file "AGENTS.md"
check deny  default write_file ".vibe/hooks/lib/guard.sh"
check deny  default write_file ".vibe/hooks.toml"
check deny  default write_file ".vibe/config.toml"
check allow default write_file ".vibe/agents/builder.toml"
check allow default write_file ".vibe/skills/git/scripts/start-branch.sh"
check allow default write_file ".github/workflows/ci.yml"
check deny  default write_file "/etc/x"
check deny  default write_file "docs/../x"
check deny  default bash "cp x .vibe/hooks/lib/guard.sh"
check allow default bash "git status"
check allow default bash "gh pr list"
check allow default bash "npm test"
check allow default bash "rm -rf src"
check allow default bash "git commit -m x"
check allow default bash "git merge dev"
check allow default bash "gh issue comment 5 --body 'plan approved'"
check allow default bash "gh pr comment 5 --body 'review done'"
check allow default bash "gh pr create --title x --body y"
check allow default bash 'vibe --agent builder "Implement issue #5 per docs/plans/5-x.md"'
check allow default bash ".vibe/skills/init/scripts/init.sh"
check allow default bash ".vibe/skills/init/scripts/new-project.sh"
check allow default bash '.vibe/skills/git/scripts/spawn-builder.sh feat 5 add-x "Implement issue #5"'
check deny  default bash "git push origin main"
check deny  default bash "git push origin HEAD:prod"
check deny  default bash "git push origin :dev"
check deny  default bash "git push origin --delete dev"
check deny  default bash "git push origin :main"
check deny  default bash "git push --force"
check ask   default bash "git push origin --delete feat/1-x"
check ask   default bash "git push origin :feat/1-x"
check deny  builder bash "git push origin --delete feat/1-x"
check deny  default bash "git push"
check deny  default bash "git push origin dev"
check deny  default bash "git push origin HEAD:dev"
check allow default bash "git push -u origin feat/5-x"
# gh pr merge has no --base flag: the base is fixed at creation, so the guard
# asks on any merge and denies the unattended/bypass forms and the doomed flag
check ask   default bash "gh pr merge 5 --squash"
check ask   default bash "gh pr merge 5"
check ask   default bash "gh pr merge 28 --delete-branch --squash"
check allow default bash "gh pr merge --help"
check deny  default bash "gh pr merge 5 --admin"
check deny  default bash "gh pr merge 5 --auto"
check deny  default bash "gh pr merge 5 --base dev --squash"
check deny  default bash "gh pr merge 5 --base=dev"
check deny  default bash "gh pr merge 5 --base staging"
check deny  default bash "gh pr merge 5 --base main"
check deny  default bash "gh pr edit 5 --base main"
# editing a PR title/body is like commenting: allowed, not asked
check allow default bash "gh pr edit 5 --title x"
check allow default bash "gh pr create --base staging --title x --body y"
check ask   default bash "gh pr close 5"
check ask   default bash "gh issue close 5"
check ask   default bash "gh api -X PUT repos/o/r/pulls/5/merge"
check ask   default bash "gh api -X DELETE repos/o/r"
check allow default bash "gh api -X GET repos/o/r/issues"
check allow default process_start "npm test"
check allow default process_start "git status"
check allow default process_start 'vibe --agent builder "Implement issue #5"'
check deny  default process_start "git push origin main"

# ---- reviewer
check deny  reviewer write_file "docs/plans/1-x.md"
check deny  reviewer edit "src/a.py"
check allow reviewer bash "rg -n token src"
check allow reviewer bash "gh pr view 5"
check deny  reviewer bash "rm -rf src"
check deny  reviewer bash "git commit -m x"
check deny  reviewer process_start "git status"
check allow reviewer bash "gh pr comment 5 --body 'lgtm'"
check allow reviewer bash "gh issue comment 5 --body 'needs tests'"
check deny  reviewer bash "gh pr close 5"
check deny  reviewer bash "gh issue close 5"

# ---- librarian
export GUARD_BRANCH=feat/1-x
check allow librarian write_file ".vibe/knowledge/wiki/index.md"
check allow librarian write_file ".vibe/knowledge/wiki/auth.md"
check allow librarian write_file ".vibe/knowledge/notes/x.md"
check allow librarian edit "/nonexistent/repo/.vibe/knowledge/wiki/repo-map.md"
check deny  librarian write_file "docs/wiki/index.md"
check deny  librarian write_file "docs/plans/1-x.md"
check deny  librarian write_file "docs/adr/0001-x.md"
check deny  librarian write_file "src/a.py"
check deny  librarian write_file ".vibe/agents/librarian.toml"
check deny  librarian write_file ".vibe/knowledge/wiki/../../x"
check deny  librarian write_file "/etc/x"
check allow librarian bash "rg -n refresh src"
check allow librarian bash "git status"
check deny  librarian bash "rm -rf src"
check deny  librarian bash ".vibe/skills/knowledge/scripts/repo-map.sh"
check deny  librarian process_start "git status"

# ---- explore
check deny  explore write_file "docs/plans/1-x.md"
check deny  explore bash "rm -rf src"
check allow explore bash "rg -n token src"
check allow explore bash "find src -name *.ts"

# ---- builder on a feature branch
export GUARD_BRANCH=feat/1-x
check allow builder write_file "src/a.py"
check allow builder write_file ".vibe/knowledge/wiki/auth.md"
check deny  builder write_file "/etc/x"
check deny  builder write_file ".vibe/hooks.toml"
check deny  builder write_file ".VIBE/hooks.toml"
check allow builder write_file ".vibe/skills/knowledge/SKILL.md"
check allow builder write_file ".vibe/prompts/builder.md"
check allow builder write_file ".vibe/README.md"
# the skill scripts are executable, so writing one lets an agent change what
# the shell exemption runs; branch protection is the backstop there
check allow builder write_file ".vibe/skills/git/scripts/start-branch.sh"
check deny  builder write_file ".vibe/config.toml"
check deny  builder write_file ".VIBE/config.toml"
check deny  builder edit "pkg/.github/workflows/ci.yml"
check allow builder bash "npm test"
check allow builder bash "cat .github/workflows/ci.yml"
check allow builder bash "rm .vibe/knowledge/wiki/old.md"
check allow builder bash "echo x > .vibe/knowledge/notes.md"
check allow builder bash "rm -rf .vibe/skills"
check deny  builder bash "cp x .vibe/config.toml"
check deny  builder bash "sed -i s/a/b/ .vibe/hooks/lib/guard.sh"
check deny  builder bash "echo x > .vibe/hooks/new.sh"
check allow builder bash "ls .vibe"
check allow builder bash "cat .vibe/README.md"
check allow builder bash "rg -n guard .vibe/hooks"
check allow default bash "ls .vibe"
check deny  builder bash "cp x .vibe/hooks/lib/guard.sh"
check allow builder bash "cd /repo && .vibe/skills/init/scripts/init.sh"
check allow builder bash "cd /repo && bash .vibe/skills/git/scripts/spawn-builder.sh feat 5 add-x \"brief\""
check deny  builder bash "cd /repo && .vibe/skills/init/scripts/init.sh && rm -rf .vibe"
check deny  builder bash "cd /repo && cp x .vibe/hooks.toml"
# CI authoring: .github/workflows/ at the repo root is writable
check allow builder bash "sed -i s/a/b/ .github/workflows/ci.yml"
check allow builder write_file ".github/workflows/ci.yml"
check allow builder write_file ".github/workflows/release.yml"
check allow builder edit ".github/workflows/ci.yml"
check allow builder bash "echo x >> .github/workflows/ci.yml"
check deny  builder write_file ".github/CODEOWNERS"
check deny  builder write_file ".github/dependabot.yml"
check deny  builder bash "sed -i s/a/b/ .github/CODEOWNERS"
check deny  builder bash "echo x > .github/x"
check deny  builder bash "rm -rf .github"
check deny  builder bash "rm -rf .github/workflows/ci.yml .vibe"
check deny  builder bash "echo x > .Vibe/config.toml"
# a bare mention of .vibe/.github is not a write: no false positives on cd, echo, etc.
check allow builder bash "cd .vibe"
check allow builder bash "cd .vibe/hooks"
check allow builder bash "cd .github && ls"
check allow builder bash "cd .vibe && cat hooks.toml"
check allow builder bash "echo see .vibe/hooks"
check allow builder bash 'git commit -m "tweak .vibe docs"'
check allow default bash "cd .vibe"
check allow default bash "gh issue comment 5 --body 'check .vibe/hooks'"
# ...but commands that can write and mention them are still denied
check deny  builder bash "rm -rf .vibe"
check deny  builder bash "mv .vibe x"
check deny  builder bash "touch .vibe/hooks/x"
check deny  builder bash "echo x >> .github/x"
check allow builder bash "cat /etc/passwd > .vibe/log"
check deny  builder bash "cd .vibe && rm -rf hooks"
check deny  builder bash "find .vibe -delete"
check deny  builder bash "git checkout -- .vibe/hooks.toml"
check allow builder bash '.vibe/skills/git/scripts/open-feature-pr.sh --title "feat(a): b (#1)" --evidence "$(npm test 2>&1 | tail -5)"'
check allow builder bash ".vibe/skills/backend/scripts/check-openapi.sh openapi.yaml"
check allow builder bash ".vibe/skills/git/scripts/start-branch.sh feat 1 x; cp a .vibe/b"
check deny  builder bash ".vibe/skills/git/scripts/start-branch.sh feat 1 x; cp a .vibe/hooks/b"
# local git is fully allowed (even merges, even touching main/dev locally)
check allow builder bash "git merge dev"
check allow builder bash "git branch -D dev"
check allow builder bash "git branch -m dev old"
check allow builder bash "git update-ref refs/heads/dev HEAD"
check allow builder bash "git checkout -B dev"
check allow builder bash "git switch -C main"
check allow builder bash "git branch -d feat/0-old"
check allow builder bash "git checkout -b feat/2-y"
check allow builder bash "git commit -m 'feat(a): b'"
# remote operations: feature-branch pushes and PR creation are allowed (a
# the main agent owns dev remotely); pushes that could move protected branches remotely are denied;
# destructive gh calls ask for human approval
check allow builder bash "git push -u origin feat/1-x"
check allow builder bash "git push origin feat/1-x"
check allow builder bash "git push origin +feat/1-x"
check allow builder bash "git push origin HEAD:feat/1-x"
check allow builder bash "git push"
check deny  builder bash "git push origin main"
check deny  builder bash "git push origin dev"
check deny  builder bash "git push origin HEAD:dev"
check deny  builder bash "git push --force"
check deny  builder bash "git push -uf origin feat/1-x"
check deny  builder bash "git push --force-with-lease=feat/1-x"
check deny  builder bash "git push --all"
check deny  builder bash "git push --mirror"
check deny  builder bash "git push origin HEAD:dev"
check deny  builder bash "git push origin HEAD:main"
check deny  builder bash "git push origin :dev"
check deny  builder bash "git push origin refs/heads/main"
check deny  builder bash "git push origin +refs/heads/dev"
check deny  builder bash "git status; git push origin main"
check deny  builder bash "gh pr merge 5 --squash"
check deny  builder bash "gh pr merge 5 --base dev --squash"
check deny  builder bash "gh pr merge 5"
check allow builder bash "gh pr merge --help"
check ask   builder bash "gh pr close 5"
check ask   builder bash "gh pr lock 5"
check ask   builder bash "gh issue close 5"
check ask   builder bash "gh api -X PUT repos/o/r/pulls/5/merge"
check ask   builder bash "gh api -X POST repos/o/r/issues/5/comments"
check ask   builder bash "gh api -X PATCH repos/o/r"
check ask   builder bash "gh api -X DELETE repos/o/r/branches/dev/protection"
check allow builder bash "gh api repos/o/r/issues/5"
check allow builder bash "gh api -X GET repos/o/r/issues"
check allow builder bash "gh pr create --title x --body y"
check allow builder bash "gh pr comment 5 --body 'review done'"

# ---- builder on dev: full local permissions there too
export GUARD_BRANCH=dev
check allow builder write_file "src/a.py"
check allow builder bash "sed -i s/a/b/ src/a.py"
check allow builder bash "git commit -m x"
check allow builder bash "npm install"
check allow builder bash "git status"
check allow builder bash ".vibe/skills/git/scripts/start-branch.sh feat 1 add-x"
check allow builder bash "bash .vibe/skills/git/scripts/start-branch.sh hotfix 2 y"
check deny  builder bash ".vibe/skills/git/scripts/start-branch.sh feat 1 x; git push origin dev"
check deny  builder bash "git push"
check deny  builder bash "git push origin"
check allow builder bash ".vibe/skills/git/scripts/start-branch.sh feat 1 x && rm -rf src"
check allow builder bash ".vibe/skills/git/scripts/start-branch.sh feat 1 x | tee log"
check allow builder bash ".vibe/skills/git/scripts/start-branch.sh \$(echo feat) 1 x"
check allow builder bash ".vibe/skills/init/scripts/init.sh"
check allow builder bash ".vibe/skills/git/scripts/open-feature-pr.sh --title 'feat(a): b (#1)'"  # pushes a feature branch + opens a PR; PRs are fine, a human merges
check allow builder bash ".vibe/skills/database/scripts/lint-migrations.sh"
check allow builder bash "git switch feat/1-x"
check allow builder bash "git switch -c feat/1-x"

# ---- the hook scripts end to end
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export XDG_RUNTIME_DIR="$tmp/run"
mkdir -p "$XDG_RUNTIME_DIR" "$tmp/repo"
git -C "$tmp/repo" init -q -b feat/1-x
hook() { "$HOOKS/$1"; }
e2e() {  # e2e <allow|deny|ask> <json>
    local out want="$1"
    out=$(printf '%s' "$2" | hook pre-tool-guard.sh 2>/dev/null)
    if { [[ "$want" == allow && -z "$out" ]] || [[ "$want" == deny && "$out" == '{"decision":"deny"'* ]] || [[ "$want" == ask && "$out" == '{"decision":"ask"'* ]]; }; then
        pass=$((pass + 1))
    else
        fail=$((fail + 1)); echo "FAIL  e2e want $want: $2 -> $out"
    fi
}
cwd="\"cwd\":\"$tmp/repo\""
echo '{"hook_event_name":"pre_llm","session_id":"P1","agent_name":"planner"}' | hook session-agent.sh
echo '{"hook_event_name":"pre_llm","session_id":"S1","parent_session_id":"P1","agent_name":"reviewer"}' | hook session-agent.sh
echo '{"hook_event_name":"pre_llm","session_id":"B1","agent_name":"builder"}' | hook session-agent.sh
e2e allow "{\"tool_name\":\"file_system.write_file\",\"tool_input\":{\"path\":\"docs/plans/1-x.md\"},$cwd,\"session_id\":\"P1\"}"
e2e deny  "{\"tool_name\":\"file_system.write_file\",\"tool_input\":{\"path\":\"src/a.ts\"},$cwd,\"session_id\":\"P1\"}"
# subagent of the planner, own name unknown: planner rules
e2e deny  "{\"tool_name\":\"file_system.write_file\",\"tool_input\":{\"path\":\"src/a.ts\"},$cwd,\"session_id\":\"S1\",\"parent_session_id\":\"P1\"}"
e2e deny  "{\"tool_name\":\"file_system.bash\",\"tool_input\":{\"command\":\"rm -rf src\"},$cwd,\"session_id\":\"S1\",\"parent_session_id\":\"P1\"}"
e2e allow "{\"tool_name\":\"file_system.bash\",\"tool_input\":{\"command\":\"rg -n token src\"},$cwd,\"session_id\":\"S1\",\"parent_session_id\":\"P1\"}"
echo '{"hook_event_name":"pre_llm","session_id":"D1","agent_name":"default"}' | hook session-agent.sh
e2e allow "{\"tool_name\":\"process.start\",\"tool_input\":{\"command\":\"vibe --agent builder \\\"Implement issue #5\\\"\"},$cwd,\"session_id\":\"D1\"}"
e2e allow "{\"tool_name\":\"process.start\",\"tool_input\":{\"command\":\"npm test\"},$cwd,\"session_id\":\"D1\"}"
e2e allow "{\"tool_name\":\"file_system.write_file\",\"tool_input\":{\"path\":\"src/a.ts\"},$cwd,\"session_id\":\"D1\"}"
e2e ask   "{\"tool_name\":\"file_system.bash\",\"tool_input\":{\"command\":\"gh pr merge 5\"},$cwd,\"session_id\":\"D1\"}"
e2e ask   "{\"tool_name\":\"file_system.bash\",\"tool_input\":{\"command\":\"gh pr merge 28 --squash\"},$cwd,\"session_id\":\"D1\"}"
e2e deny  "{\"tool_name\":\"file_system.bash\",\"tool_input\":{\"command\":\"gh pr merge 5 --base dev --squash\"},$cwd,\"session_id\":\"D1\"}"
e2e deny  "{\"tool_name\":\"file_system.bash\",\"tool_input\":{\"command\":\"gh pr merge 5 --squash\"},$cwd,\"session_id\":\"B1\"}"
e2e deny  "{\"tool_name\":\"file_system.bash\",\"tool_input\":{\"command\":\"gh pr merge 5 --base staging\"},$cwd,\"session_id\":\"D1\"}"
e2e deny  "{\"tool_name\":\"file_system.bash\",\"tool_input\":{\"command\":\"git push origin HEAD:dev\"},$cwd,\"session_id\":\"D1\"}"
e2e deny  "{\"tool_name\":\"file_system.bash\",\"tool_input\":{\"command\":\"git push origin HEAD:dev\"},$cwd,\"session_id\":\"B1\"}"
e2e deny  "{\"tool_name\":\"file_system.write_file\",\"tool_input\":{\"path\":\".vibe/config.toml\"},$cwd,\"session_id\":\"D1\"}"
e2e allow "{\"tool_name\":\"file_system.bash\",\"tool_input\":{\"command\":\"git commit -m x\"},$cwd,\"session_id\":\"B1\"}"
e2e deny  "{\"tool_name\":\"file_system.bash\",\"tool_input\":{\"command\":\"git push origin main\"},$cwd,\"session_id\":\"B1\"}"
e2e allow "{\"tool_name\":\"file_system.bash\",\"tool_input\":{\"command\":\"git push -u origin feat/1-x\"},$cwd,\"session_id\":\"B1\"}"
e2e allow "{\"tool_name\":\"file_system.bash\",\"tool_input\":{\"command\":\"git merge dev\"},$cwd,\"session_id\":\"B1\"}"
e2e allow "{\"tool_name\":\"file_system.bash\",\"tool_input\":{\"command\":\"cd .vibe\"},$cwd,\"session_id\":\"B1\"}"
e2e deny  "{\"tool_name\":\"file_system.bash\",\"tool_input\":{\"command\":\"rm -rf .vibe\"},$cwd,\"session_id\":\"B1\"}"
echo '{"hook_event_name":"pre_llm","session_id":"W1","parent_session_id":"O1","agent_name":"librarian"}' | hook session-agent.sh
e2e allow "{\"tool_name\":\"file_system.write_file\",\"tool_input\":{\"path\":\".vibe/knowledge/wiki/index.md\"},$cwd,\"session_id\":\"W1\",\"parent_session_id\":\"O1\"}"
e2e deny  "{\"tool_name\":\"file_system.write_file\",\"tool_input\":{\"path\":\".vibe/skills/knowledge/SKILL.md\"},$cwd,\"session_id\":\"W1\",\"parent_session_id\":\"O1\"}"
e2e deny  "{\"tool_name\":\"file_system.write_file\",\"tool_input\":{\"path\":\"src/a.ts\"},$cwd,\"session_id\":\"W1\",\"parent_session_id\":\"O1\"}"
e2e deny  "{\"tool_name\":\"file_system.bash\",\"tool_input\":{\"command\":\"rm -rf src\"},$cwd,\"session_id\":\"W1\",\"parent_session_id\":\"O1\"}"
# subagent with no record of its own: parent's rules
e2e deny  "{\"tool_name\":\"file_system.bash\",\"tool_input\":{\"command\":\"rm -rf src\"},$cwd,\"session_id\":\"S2\",\"parent_session_id\":\"P1\"}"
e2e allow "{\"tool_name\":\"file_system.search_replace\",\"tool_input\":{\"file_path\":\"src/a.ts\"},$cwd,\"session_id\":\"B1\"}"
e2e deny  "{\"tool_name\":\"file_system.edit\",\"tool_input\":{\"file_path\":\".vibe/hooks/lib/guard.sh\"},$cwd,\"session_id\":\"B1\"}"
e2e allow "{\"tool_name\":\"file_system.write_file\",\"tool_input\":{\"path\":\".vibe/skills/git/scripts/start-branch.sh\"},$cwd,\"session_id\":\"B1\"}"
e2e deny  "{\"tool_name\":\"process.start\",\"tool_input\":{\"command\":\"git push --force\"},$cwd,\"session_id\":\"B1\"}"
e2e deny  "{\"tool_name\":\"file_system.bash\",\"tool_input\":{\"command\":\"ls\"},$cwd,\"session_id\":\"NOPE\"}"
e2e deny  "{\"tool_name\":\"file_system.bash\",\"tool_input\":{\"command\":\"ls\"},$cwd,\"session_id\":\"../x\"}"
echo '{"hook_event_name":"session_end","session_id":"P1"}' | hook session-agent.sh
if [[ -f "$XDG_RUNTIME_DIR/vibe-guard-$(id -u)/P1" ]]; then
    fail=$((fail + 1)); echo "FAIL  session_end did not remove P1"
else
    pass=$((pass + 1))
fi

echo "$pass passed, $fail failed"
[[ $fail -eq 0 ]]
