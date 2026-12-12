# Components

Build small, focused, reusable components.

## Principles

- **Single responsibility:** One component does one thing.
- **Props over global state:** Pass data down via props, emit events up.
- **Colocated tests:** Test file lives next to the component.
- **No business logic:** Keep logic out of components; move it to hooks or services.

## Example

```jsx
// Button.tsx
interface ButtonProps {
  label: string;
  onClick: () => void;
  disabled?: boolean;
}

export function Button({ label, onClick, disabled }: ButtonProps) {
  return (
    <button disabled={disabled} onClick={onClick}>
      {label}
    </button>
  );
}

// Button.test.tsx (same directory)
describe('Button', () => {
  it('calls onClick when clicked', () => {
    const onClick = jest.fn();
    render(<Button label="Click me" onClick={onClick} />);
    fireEvent.click(screen.getByRole('button'));
    expect(onClick).toHaveBeenCalled();
  });
});
```

## Avoid

- Global state in components (use context or Zustand)
- Conditional rendering of multiple unrelated things
- Side effects in render (use useEffect)
- Props that are functions (unless absolutely necessary)

## References

- State: `state.md`
- Accessibility: `a11y.md`
- Addy Osmani components skill: <!-- link: add -->
