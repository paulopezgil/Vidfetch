# 18 — Validate the Ruff config and make lint a real check

Issue: #18. Type: `fix`. Branch: `fix/18-ruff-lint` from `dev`.

> Revision 2. Revision 1 claimed `backend/app` passes `E,F` with 0 errors and that the
> legacy modules' violations were "unused imports and undefined names". Both were wrong:
> the first came from reading an empty `tail` of a passing run as a failure-free count, and
> the second ignored that most hits were `E501` at ruff's 88-column default. The numbers
> below were re-measured with `--statistics`, not inferred. Acting on revision 1 would have
> produced a config that cannot pass and 26 needless line rewraps.

## Measured (ruff 0.17.6, in the worktree's throwaway `.venv`)

| Scope + rule set | Result |
| --- | --- |
| `ruff check backend`, config as committed today | **1265** |
| `ruff check backend --isolated` (ruff's own defaults) | 523 |
| `backend` with `select = ["E","F"]`, `line-length` 88 | 43 |
| `backend` with `select = ["E","F"]`, `line-length` 100 | **14** |
| `backend` with `select = ["E","F"]`, `line-length` 120 | 7 |
| longest line in `backend/**.py` | 109 |
| `backend/app` with `E,F,C901,PLR0911,PLR0912,PLR0913,PLR0915` at 8/25 | 59 |
| `PLR2004` alone across `backend` | 450 |

Three conclusions:

1. **Ruff 0.17's default rule set is far wider than `E`/`F`** (523 hits with no config), and the
   committed config only sets `extend-select`, so it inherits all of it. Pin `select`.
2. **`line-length = 100`** fits this codebase (longest line 109; 43 hits become 14). Do not set
   120 to make the count smaller — 100 is the conventional choice and only a handful of lines
   need wrapping.
3. **The complexity rules cannot pass on today's v2 code** (59 violations, including a
   193-statement `_process_playlist` and a 69-statement `download_video`). Enforcing them here
   would mean refactoring shipped services and changing public signatures — out of scope for a
   lint-config issue. **Issue #20 owns that refactor**; this issue does not hide the violations.

## Changes

### 1. `pyproject.toml` — pin the rule set and the width

```toml
[tool.ruff]
target-version = "py311"
line-length = 100

[tool.ruff.lint]
# Pinned on purpose: ruff's default rule set is wide and changes between releases.
# PLR2004 is absent deliberately — 450 hits, dominated by HTTP status and size
# comparisons. The complexity rules (C901, PLR09xx) are issue #20: they report 59
# violations in backend/app today and are re-added there once the services are split.
select = ["E", "F"]
```

Replace the existing `extend-select`/`mccabe`/`pylint` keys. No `per-file-ignores`, no `# noqa`.

### 2. Delete the two configs that cannot be enforced yet

- Delete `backend/app/api/routes/ruff.toml`. As committed it extends the root config, which now
  selects only `E`/`F`, so its `max-statements`/`max-branches`/`max-complexity` limits can never
  fire — an inert file that claims enforcement. Issue #20 re-adds it with the right `extend`
  target.
- Do **not** add `backend/app/ruff.toml` in this PR (issue #20 adds it).

### 3. Fix the 14 remaining `E`/`F` violations

```bash
.venv/bin/ruff check backend --statistics      # after step 1
```

Expect `E501` (lines over 100 columns) plus a few `F401`/`F841`. Wrap the long lines and remove
the genuinely unused imports/variables — no behaviour change, no public renames, nothing outside
the reported lines. Do not run `ruff format` over untouched files.

### 4. Make lint run

- `backend/requirements-dev.txt`: add `ruff>=0.17,<0.18`.
- `.github/workflows/ci.yml`: in the `backend` job, after the pytest step, add
  `run: ruff check backend`.
- `scripts/check_v2.sh`: add a `ruff check backend` step after the backend tests, with an
  `==> Lint` banner matching the other steps.

### 5. `AGENTS.md` — update `## Project`

Keep `- Lint: \`ruff check backend\`` with the config path `pyproject.toml`, delete the
`- Lint status: config added ... never run ...` line, and replace it with
`- Verified 2026-12-09: ruff check backend → All checks passed!` only if that is what you see.

## Out of scope

- No refactors of `backend/app/services/**` or route handlers; no new Ruff rules; no `PLR2004`;
  no `ruff format`.

## Proof (paste the real output in the PR)

```bash
.venv/bin/ruff check backend                    # All checks passed!
.venv/bin/ruff check backend --statistics       # no output
.venv/bin/ruff check --show-settings backend/main.py | grep 'Settings path'
                                                # .../pyproject.toml  (and only that)
grep -c ruff backend/requirements-dev.txt       # 1
env -u LD_LIBRARY_PATH ./scripts/check_v2.sh    # exit 0, now including ==> Lint
```
