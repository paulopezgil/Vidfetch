# The `## Project` section of AGENTS.md

AGENTS.md is loaded into every Vibe session, so this section tells every agent how this project works. Keep it short: facts an agent needs and can't cheaply rediscover.

## What goes in it

1. **Commands**: the exact commands to install dependencies, run tests, lint (and type check), build, and start a dev server. Include how to run a single test if the runner supports it.
2. **Layout**: the main folders, one line each. Skip generated and vendored folders. If the project uses FastAPI or FastMCP, add: "Layout: thin `main`, routers, one function per file in `services/`; see the backend skill."
3. **Stack**: language and version, framework, database, package manager, CI.
4. **Gotchas**: anything unusual an agent must know, such as required services (`docker compose up db`), environment variables (names only, never values), generated code that must not be edited, or slow tests.

## Rules

- **Every command comes from a real file.** Look in `package.json` scripts, `pyproject.toml`, `Makefile`, `justfile`, `Taskfile.yml`, `Cargo.toml`, `go.mod`, `docker-compose.yml`, `.github/workflows/*.yml`, `.tool-versions` or `.nvmrc`, and the README. CI workflows show what actually runs.
- **Note where each command comes from**, in a short comment at the end of the line, so a human can check it.
- **Anything you can't confirm is a `TODO: …`**, saying what is missing. Never guess a command, a version, or a folder's purpose.
- **Write only the `## Project` section.** It ends where the next `## ` heading or the `<!-- vibe-template:start -->` marker begins. Never touch the marked block.
- **If the section already has content, update it.** Keep what is still true, fix what is wrong, and add what is missing. Don't rewrite it from scratch, and don't drop a human's notes.
- No secrets, tokens, or environment variable values.
- **Never document a guard bypass.** Do not write instructions that route around the pre-tool guard (no globs like `.[!.]*/`, aliases, `sh -c`, or other indirection to hide a `.vibe/` or `.github/` path from it). If the guard denies a command, the gotcha is "the guard blocks this — ask a human", nothing else.

## Skeleton

```markdown
## Project

### Commands
- Install: `…`   <!-- source -->
- Test: `…`
- Single test: `…`
- Lint: `…`
- Type check: `…`
- Build: `…`
- Dev server: `…`

### Layout
- `…/`: …

### Stack
- Language: …
- Framework: …
- Database: …
- CI: …

### Gotchas
- …
```

Drop a line that doesn't apply (for example, there is no dev server for a library), rather than writing "n/a".

## Example: a small project

```markdown
## Project

### Commands
- Install: `npm ci`   <!-- package-lock.json, .github/workflows/ci.yml -->
- Test: `npm test`   <!-- package.json scripts.test = vitest run -->
- Single test: `npx vitest run src/routes/auth.test.ts`
- Lint: `npm run lint`   <!-- package.json scripts.lint = eslint . -->
- Type check: `npm run typecheck`   <!-- package.json scripts.typecheck = tsc --noEmit -->
- Build: `npm run build`
- Dev server: `npm run dev` (port 3000)   <!-- package.json, README "Development" -->

### Layout
- `src/routes/`: HTTP handlers, one file per resource
- `src/db/`: query functions; `src/db/migrations/` holds SQL migrations
- `src/lib/`: shared helpers
- `openapi.yaml`: the API contract
- `tests/e2e/`: end-to-end tests against a running server

### Stack
- Language: TypeScript, Node 20   <!-- .nvmrc -->
- Framework: Fastify 4
- Database: PostgreSQL 16 via `pg`   <!-- docker-compose.yml -->
- CI: GitHub Actions, `.github/workflows/ci.yml` runs lint, typecheck and test

### Gotchas
- Tests need the database: `docker compose up -d db` first.
- Env vars: `DATABASE_URL`, `JWT_SECRET` (see `.env.example`).
- TODO: e2e tests are not in CI; no script found to run them.
```
