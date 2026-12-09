---
name: backend
description: >
  Loaded when working on backend/API code. Used by Builder and Planner for context.
---

# Backend Skill

This skill provides routing and reference files for backend development.

| Task | Reference file | Scripts |
|------|-----------------|---------|
| Design API contracts | `references/api-contract.md` | `scripts/check-openapi.sh` |
| Handle errors properly | `references/errors.md` | (none) |
| Implement authentication | `references/auth.md` | (none) |
| Add observability | `references/observability.md` | (none) |
| FastAPI or FastMCP app, new endpoint, tool or service | `references/python-service-layout.md` | (none) |
| Other frameworks | `references/framework.md` | (none) |

## Before you start

1. **New API endpoint?** Read `references/api-contract.md`. The OpenAPI spec is the source of truth.
2. **Error handling?** Read `references/errors.md`. Use RFC 9457 (Problem Details) format.
3. **Authentication?** Read `references/auth.md`. Check on every request server-side.
4. **Adding metrics/logging?** Read `references/observability.md`. Use OpenTelemetry and structured logs.
5. **Python service (FastAPI or FastMCP)?** Read `references/python-service-layout.md` before adding an endpoint, tool or service. Other stacks: `references/framework.md`.

## Conventions

- API contracts are defined in OpenAPI spec before code is written
- Errors follow RFC 9457 format with `type`, `title`, `status`, `detail`, `instance`
- Authentication is checked on every request; deny by default
- Logs are structured JSON with correlation IDs; no secrets or PII
- Changes to API contracts that break clients require a `!` commit and an ADR
- `main.py` only builds the app or server and includes routers or mounts sub-servers
- Endpoints and tools are thin: parse input, call one service function, return the result
- Logic lives in `services/<concept>/`, one function per file, re-exported from the folder's `__init__.py`

## Scripts

- Script: `scripts/check-openapi.sh [SPEC] [--base REF]` validates the OpenAPI spec (Redocly CLI) and lists breaking changes against `origin/dev` (oasdiff). Run it from the project root as `.vibe/skills/backend/scripts/check-openapi.sh` whenever the spec changes. A breaking change fails unless the branch adds an ADR in `docs/adr/`; the PR title then needs a `!`.
