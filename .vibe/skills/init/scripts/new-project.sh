#!/usr/bin/env bash
# Create the git repository for a brand-new project that has .vibe/ but no
# .git yet: an initial main branch with one empty commit, plus a dev branch.
# Never touches an existing repo, never adds a remote, never commits content.
#
#   .vibe/skills/init/scripts/new-project.sh     (from the project root)
#   then: vibe  ->  /init

set -euo pipefail

if [[ "${1-}" == "-h" || "${1-}" == "--help" ]]; then
    sed -n '2,6p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
    exit 0
fi

# --- preconditions: only a fresh, otherwise empty project
if [[ -e .git ]]; then
    echo "Error: this directory is already a git repository; nothing to do" >&2
    exit 1
fi
if [[ ! -d .vibe ]]; then
    echo "Error: no .vibe/ folder here; copy the template into .vibe/ first" >&2
    exit 1
fi
shopt -s nullglob dotglob
others=(*)
shopt -u nullglob dotglob
for entry in "${others[@]}"; do
    if [[ "$entry" != ".vibe" ]]; then
        echo "Error: this directory is not empty (found '$entry'); refusing to init a repo here" >&2
        exit 1
    fi
done

# --- create main with one empty commit, then dev
git init -q -b main 2>/dev/null || { git init -q && git symbolic-ref HEAD refs/heads/main; }
if git config user.email >/dev/null 2>&1; then
    git commit -q --allow-empty -m "chore: initial commit"
else
    git -c user.name="vibe" -c user.email="vibe@localhost" commit -q --allow-empty -m "chore: initial commit"
fi
git branch dev

echo "Created git repo: branch main (one empty commit) + branch dev."
echo "Next: run 'vibe' in this directory and type /init to set up AGENTS.md and docs/."
