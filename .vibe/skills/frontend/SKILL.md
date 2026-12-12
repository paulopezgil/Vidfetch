---
name: frontend
description: >
  Loaded when working on frontend/UI code. Used by Builder and Planner for context.
---

# Frontend Skill

This skill provides routing and reference files for frontend development.

| Task | Reference file | Scripts |
|------|-----------------|---------|
| Build reusable components | `references/components.md` | (none) |
| Manage state correctly | `references/state.md` | (none) |
| Ensure accessibility | `references/a11y.md` | (none) |
| Use framework patterns | `references/framework.md` | (pending stack decision) |

## Before you start

1. **New component?** Read `references/components.md`. Small, composable, colocated tests.
2. **Managing state?** Read `references/state.md`. Keep it minimal and derived where possible.
3. **Accessibility?** Read `references/a11y.md`. Semantic HTML first, keyboard navigation, contrast.
4. **Framework patterns?** Read `references/framework.md` (stack-specific; filled in once the project picks its framework).

## Conventions

- Components are small and focused (do one thing)
- Props drive behavior, not global state
- Tests are colocated with components
- No business logic in views (move it to hooks or services)
- Semantic HTML first, then CSS
- Keyboard navigation works (not just mouse)
- Color contrast meets WCAG AA standard
