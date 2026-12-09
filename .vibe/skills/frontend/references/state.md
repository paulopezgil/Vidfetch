# State management

Keep state minimal and derived where possible.

## Rules

- **Server state vs client state:** Server state (from API) is different. Use SWR/React Query for server state; local state for UI.
- **One source of truth:** Don't duplicate data in multiple places.
- **Derive, don't duplicate:** If you can compute a value from other state, do it; don't store it.
- **Minimize global state:** Most state should be local to a component or subtree.

## Example

```jsx
// ❌ BAD (duplicated state)
const [users, setUsers] = useState([]);
const [userCount, setUserCount] = useState(0);  // duplicate of users.length

// ✅ GOOD (derived state)
const [users, setUsers] = useState([]);
const userCount = users.length;  // derived
```

## Tools

- **Local state:** `useState` (React)
- **Server state:** SWR, React Query, TanStack Query
- **Global state:** Context + useReducer, Zustand, Redux (if needed)

Avoid Redux unless you have complex global state changes with many reducers.

## References

- Components: `components.md`
- Accessibility: `a11y.md`
