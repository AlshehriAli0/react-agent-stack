# A test earns its place by failing when the code breaks

Before writing a test, ask what change would make it fail. If the honest answer is "a rename", it is not a
test. If it is "the retry stops backing off", write it.

This covers logic with a failure mode: a decision, a retry, a queue, a lifecycle, a state machine, a
transform, a parser. Screens and styling are verified by looking at them.

| Open this too                              | When                                                                                                                |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| [`agentic-testing.md`](agentic-testing.md) | a feature is finished and something has to drive the real app: layout, gestures, dropped frames, re-renders, memory |

## Contents

- [Running](#running)
- [What to test](#what-to-test)
- [Shape](#shape)
- [Time and other ambient inputs](#time-and-other-ambient-inputs)
- [Testing without a native runtime](#testing-without-a-native-runtime)
- [Proving a test works](#proving-a-test-works)
- [Tests that guard nothing](#tests-that-guard-nothing)
- [Going deeper](#going-deeper)

## Running

`bun test src/` — also part of `bun verify`. Tests live in a `test/` folder beside the code they cover, named
`<file>.test.ts`: `src/stores/test/settings-store.test.ts` covers `src/stores/settings-store.ts`. A folder
rather than a sibling file keeps the module's own directory readable as the module, and gives shared
fixtures somewhere to live before you need them.

The runner is `bun:test`. `describe`, `test`, `expect`, `beforeEach`, `mock`, `spyOn` and `setSystemTime`
all import from there. There is no Jest, no `jest-expo`, no react-native-testing-library and no test config
file, so anything written against those APIs will not run here.

The gate skips the test step when the project has no test file at all, which makes the first test in a
module also the moment tests start being enforced for it.

## What to test

Test the behaviour a caller depends on, through the interface a caller uses. A test that reaches into a
module's internals breaks on every refactor and passes through every real bug.

Worth a test:

- A decision with more than one branch, especially the branch nobody hits in development.
- Anything with a retry, a timeout, or a backoff — write the case where it gives up.
- A transform between two shapes, with the empty and malformed inputs included.
- A bug you just fixed. Write the test that would have caught it, and watch it fail before the fix.
- A subtle contract you are relying on, even a library's. The store subscription tests in
  `src/stores/test/settings-store.test.ts` exist because "writing one field does not wake a listener on another"
  is the assumption the whole state design rests on, and nothing else would tell us if it stopped being
  true.

Not worth a test: that a component renders, that a getter returns what was just set, that the type system is
working. If another test already guards the behaviour, a second one is a copy that doubles the cost of every
change to it.

## Shape

One behaviour per test, and the name is the behaviour:

```ts
test("setting the same value again notifies nobody", () => {
  ...
});
```

Arrange, act, assert, in that order and visibly separated. A test with two acts and four assertions tells
you something broke, not what.

Assert on the specific thing. `expect(count).toBe(1)` says what should have happened;
`expect(count).toBeGreaterThan(0)` passes when it happened four times. A snapshot is the extreme form of the
same problem: it asserts that the output is whatever it was last time, which is not a claim about
correctness, and it goes green again the moment someone reruns it with the update flag.

No conditionals in a test. A branch means two tests, and a test that only sometimes asserts is a test that
sometimes passes for free.

## Time and other ambient inputs

A backoff, an expiry, a debounce and a cache TTL are all decisions about time, and testing them by actually
waiting produces a suite that is both slow and flaky.

`setSystemTime` moves what `Date.now()` and `new Date()` return, which covers anything that computes a delay
or compares two timestamps. It does not fast-forward `setTimeout`, so a function that sleeps still sleeps.

The better fix is upstream. A function handed the current time, the delay, or the random value as an
argument needs no clock control and no mock. The same goes for the network: a module handed a `fetch` is
testable, a module that reaches for the global one is not.

## Testing without a native runtime

`bun test` runs in Bun, not in React Native, so anything reaching MMKV, Nitro, or a native module will not
load. Keep the logic separable from the native call and test the logic:

```ts
// what: MMKV imports need a native runtime; tests replace the storage boundary.
const makeStore = () => observable({ themeMode: "system", hapticsEnabled: true });
```

`mock.module` can replace a module's exports when there is no other way, but reach for it last — it binds to
a module id, so it keeps working exactly until someone moves the file.

If a module cannot be tested without a device, that is a signal about the module: the decision and the
native call want to be different functions, with the decision taking its inputs as arguments. Accept
dependencies rather than constructing them, and return values rather than mutating something. Both make a
test possible without a mock, and both are [`../structure.md`](../structure.md).

## Proving a test works

A passing test proves nothing until you have seen it fail. Break the thing it claims to check — flip a
comparison, delete a line — and confirm the test goes red. Then put it back.

This is the only way to catch a test that asserts on a value it also computed, or one whose subject is never
actually invoked.

## Tests that guard nothing

A test is worth keeping when it changes only when the intended behaviour changes, and fails only when that
behaviour regresses. Three kinds fail that test, and they get deleted rather than fixed:

- **It depends on the past.** It asserts that removed code stays gone: a deleted feature, a module absent
  from its old path. Bringing it back would be a decision, not a regression.
- **It depends on nothing.** No change to the code can make it fail: it checks that React renders or a press
  fires, it mocks the unit under test and asserts what the mock returns, or it asserts what the types
  already guarantee.
- **It depends on the implementation.** It changes whenever the code does, even when behaviour did not: the
  expected value is computed with the same logic as the code, or it asserts private state, call order, or
  which helper ran.

```ts
// computed the same way as the code, so a wrong formula still passes
expect(applyDiscount(price, 0.2)).toBe(price - price * 0.2);
// the number a caller expects
expect(applyDiscount(100, 0.2)).toBe(80);

// private state: breaks on a refactor, passes through a real bug
expect(cart._items.length).toBe(1);
// what a caller sees
expect(cart.total()).toBe(book.price);
```

When a test like that also covers something a caller relies on, rewrite it against that behaviour instead of
deleting the coverage. And when a test goes, so does any production code that only existed for it: a
`_resetCacheForTests` export is a hole in the module's interface that nothing else should be able to call.

## Going deeper

Navigation, layout, gestures and "does this feel right" are not reachable from here at all — that is
[`agentic-testing.md`](agentic-testing.md), which drives the running app.

- `bun test` — <https://bun.sh/docs/cli/test>
- Matchers — <https://bun.sh/docs/test/writing>
- Mocks and spies — <https://bun.sh/docs/test/mocks>
- Dates and times in tests — <https://bun.sh/docs/test/time>
