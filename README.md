# ayme-testing-recipes

Minimal experiments around one Playwright matcher: `toHaveState`.

The point is small on purpose:

- use normal Playwright locators and page objects
- expose async query methods for the facts a test cares about
- assert those facts with one matcher instead of repeating DOM-level checks

```ts
await expect(todoPage).toHaveState({
  itemCount: 2,
  itemsLeftCount: 1,
});
```

This repo currently contains:

- `src/to-have-state/index.ts`: the standalone matcher
- `src/to-have-state/tests/to-have-state.spec.ts`: runtime coverage
- `src/to-have-state/tests/to-have-state.type-test.ts`: type coverage under `tsc`
- `src/to-have-state/examples/todomvc.spec.ts`: a TodoMVC example against the public Playwright demo
