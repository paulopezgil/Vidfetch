#!/usr/bin/env bash
# Generate .vibe/knowledge/wiki/repo-map.md: a deterministic, token-budgeted map of
# the repository (one block per source file with its key symbols and line numbers).
#
#   .vibe/skills/knowledge/scripts/repo-map.sh [--output PATH] [--max-chars N]
#
# Run from the project root, after branching and whenever source files change.
# Parser preference: tree-sitter tags, then ctags, then a built-in grep-based
# signature extractor. Output is markdown; do not edit it by hand.

set -euo pipefail

output=".vibe/knowledge/wiki/repo-map.md"
max_chars=8000
while [[ $# -gt 0 ]]; do
    case "$1" in
        --output)    output="$2"; shift 2 ;;
        --max-chars) max_chars="$2"; shift 2 ;;
        -h|--help)   sed -n '2,9p' "$0"; exit 0 ;;
        *) echo "unknown argument: $1" >&2; exit 2 ;;
    esac
done

root=$(git rev-parse --show-toplevel 2>/dev/null || pwd)
cd "$root"
commit=$(git rev-parse --short HEAD 2>/dev/null || echo "no-commit")
date=$(date +%F)

# Source files only: tracked, with a known code extension, skipping docs,
# config dirs and generated/lock files.
ext_re='\.(py|js|jsx|ts|tsx|mjs|cjs|go|rs|java|kt|kts|swift|rb|php|c|h|cc|cpp|hpp|cs|sh|bash|zsh|sql)$'
skip_re='(^|/)(docs/|\.vibe/|\.github/|node_modules/|vendor/|dist/|build/|__pycache__/)|\.(lock|sum|min\.js|map)$'
mapfile -t files < <(git ls-files | grep -E "$ext_re" | grep -vE "$skip_re" | sort)

# Signature regex per extension for the grep fallback.
sig_for() {
    case "$1" in
        py)        echo '^[[:space:]]*(async[[:space:]]+def|def|class)[[:space:]]' ;;
        js|jsx|ts|tsx|mjs|cjs) echo '^(export[[:space:]]+)?(default[[:space:]]+)?(async[[:space:]]+)?(function|class|interface|type|enum|const|let|var)[[:space:]]' ;;
        go)        echo '^(func|type)[[:space:]]' ;;
        rs)        echo '^(pub([[:space:]]+\([^)]*\))?[[:space:]]+)?(fn|struct|enum|impl|trait|mod|const|static)[[:space:]]' ;;
        java|kt|kts) echo '^[[:space:]]*(public|private|protected|internal|abstract|final|static|sealed|data|open|partial)*[[:space:]]*(class|interface|enum|object|fun|val|var|typealias)[[:space:]]' ;;
        rb)        echo '^(class|module|def)[[:space:]]' ;;
        php)       echo '^(abstract[[:space:]]+|final[[:space:]]+)?(class|interface|trait|function)[[:space:]]' ;;
        c|h|cc|cpp|hpp) echo '^[[:space:]]*(class|struct|enum|typedef|template|void|int|char|bool|auto|static|inline|#define)[[:space:]]' ;;
        cs)        echo '^[[:space:]]*(public|private|protected|internal|static|abstract|sealed|partial)*[[:space:]]*(class|interface|enum|struct|record)[[:space:]]' ;;
        sh|bash|zsh) echo '^[a-zA-Z_][a-zA-Z0-9_]*\(\)[[:space:]]*\{' ;;
        sql)       echo '^(CREATE|create)[[:space:]]+(TABLE|INDEX|VIEW|FUNCTION|PROCEDURE)' ;;
        *)         echo '^(class|def|function|fn|func|struct|trait|impl|type|module|sub|#define)[[:space:]]' ;;
    esac
}

# symbols_of <file> -> "L<line> <kind> <name>" lines, best-effort per parser.
symbols_of() {
    local f="$1" ext="${1##*.}"
    if command -v tree-sitter >/dev/null 2>&1; then
        tree-sitter tags "$f" 2>/dev/null | awk -F'\t' -v f="$f" '$1 == f { printf "L%s %s %s\n", $2, $3, $4 }' || true
        return
    fi
    if command -v ctags >/dev/null 2>&1; then
        ctags -x --sort=no "$f" 2>/dev/null | awk '{ printf "L%s %s %s\n", $3, $2, $1 }' || true
        return
    fi
    local re; re=$(sig_for "$ext")
    { grep -nE "$re" "$f" 2>/dev/null || true; } | while IFS= read -r l; do
        line=${l%%:*}; rest=${l#*:}
        name=$(printf '%s' "$rest" | sed -E \
            ':a; s/^[[:space:]]*(export|default|async|pub|public|private|protected|internal|abstract|final|static|sealed|data|open|partial|inline|virtual|override|mut|const|let|var|type|class|def|function|fn|func|struct|enum|impl|trait|mod|interface|object|fun|val|typealias|record|CREATE|create|TABLE|INDEX|VIEW|FUNCTION|PROCEDURE|template)[[:space:]]+//; ta' \
            | sed -E 's/[(<,:{[:space:]].*$//')
        if [[ -n "$name" ]]; then printf 'L%s def %s\n' "$line" "$name"; fi
    done
}

# Rank: files with more symbols first, then by path. Emit until the budget.
ranked=$(mktemp); body=$(mktemp); trap 'rm -f "$ranked" "$body"' EXIT
total_syms=0
for f in "${files[@]}"; do
    syms=$(symbols_of "$f")
    n=0
    if [[ -n "$syms" ]]; then n=$(printf '%s\n' "$syms" | grep -c .); fi
    total_syms=$((total_syms + n))
    printf '%d %s\n' "$n" "$f" >>"$ranked"
done

used=0
while read -r n f; do
    [[ "$n" -gt 0 ]] || continue
    syms=$(symbols_of "$f")
    block="## $f"$'\n'"$syms"$'\n'
    if (( used + ${#block} > max_chars )); then continue; fi
    printf '%s' "$block" >>"$body"
    used=$((used + ${#block}))
done < <(sort -k1,1nr -k2 "$ranked")

emitted=0
if [[ -s "$body" ]]; then emitted=$(grep -c '^## ' "$body"); fi
total_with_syms=$(awk '$1 > 0' "$ranked" | wc -l)
truncated=$((total_with_syms - emitted))

mkdir -p "$(dirname "$output")"
{
    echo "# Repository map"
    echo
    echo "Generated from commit \`$commit\` on $date by \`.vibe/skills/knowledge/scripts/repo-map.sh\`."
    note="${#files[@]} source files, $total_syms symbols"
    if (( truncated > 0 )); then note="$note ($truncated files truncated at $max_chars chars)"; else note="$note (complete)"; fi
    echo "Do not edit by hand; regenerate. $note."
    echo
    cat "$body"
} >"$output"
echo "wrote $output (${#files[@]} files, $total_syms symbols, $truncated truncated)"
