# A test earns its place by failing when the code breaks

Before writing a test, name the change that would make it fail. "A rename" means it is not a test; "the retry
stops backing off" means write it.

Tests cover logic with a failure mode: a decision, a retry, a queue, a lifecycle, a state machine, a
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

`bun test src/`, also part of `bun verify`. Name a test `<file>.test.ts`, in the `test/` folder beside what it
covers: `src/stores/test/settings-store.test.ts` covers `src/stores/settings-store.ts`.

The runner is `bun:test`: `describe`, `test`, `expect`, `beforeEach`, `mock`, `spyOn` and `setSystemTime` all
import from there. There is no Jest, no `jest-expo` and no react-native-testing-library, so anything written
against those APIs will not run here.

The gate skips the test step when the project has no test file at all, so the first test is also the moment
tests start being enforced.

## What to test

Test the behaviour a caller depends on, through the interface a caller uses.

- A decision with more than one branch, especially the branch nobody hits in development.
- Anything with a retry, a timeout, or a backoff: write the case where it gives up.
- A transform between two shapes, with the empty and malformed inputs included.
- A bug you just fixed: the test that would have caught it.
- A subtle contract you are relying on, even a library's. The store subscription tests in
  `src/stores/test/settings-store.test.ts` exist because "writing one field does not notify a listener on
  another" is the assumption the whole state design rests on.

## Shape

One behaviour per test, named after it: `test("setting the same value again notifies nobody", ...)`.

Assert on the specific thing. `expect(count).toBe(1)` says what should have happened;
`expect(count).toBeGreaterThan(0)` passes when it happened four times. A snapshot is the extreme form: it
claims the output is whatever it was last time, and goes green again the moment someone reruns it with the
update flag.

## Time and other ambient inputs

`setSystemTime` moves what `Date.now()` and `new Date()` return, which covers anything that computes a delay
or compares two timestamps. It does not fast-forward `setTimeout`, so a function that sleeps still sleeps.

The better fix is upstream. A function handed the current time, the delay, or the random value as an argument
needs no clock control and no mock. The same goes for the network: a module handed a `fetch` is testable, a
module that reaches for the global one is not.

## Testing without a native runtime

`bun test` runs in Bun, not in React Native, so anything reaching MMKV, Nitro, or a native module will not
load. `src/test/setup.ts`, preloaded by `bunfig.toml`, replaces `@/lib/storage` before any test file, so a
test imports the real store and calls its real actions.

Reach for `mock.module` last: it binds to a module id, so it keeps working exactly until someone moves the
file. A module that cannot be tested without a device wants splitting, so the decision takes its inputs as
arguments and returns a value, apart from the native call ([`../structure.md`](../structure.md)).

## Proving a test works

Watch every new test fail before trusting it: break the thing it claims to check (flip a comparison, delete a
line), confirm it goes red, and put it back. This is the only way to catch a test that asserts on a value it
also computed, or one whose subject is never actually invoked.

## Tests that guard nothing

A test is worth keeping when it fails only if the intended behaviour regresses. Delete one that repeats
another test's behaviour, or that depends:

- **on the past**: it asserts that removed code stays gone;
- **on nothing**: it checks that React renders or a press fires, that a getter returns what was just set, what
  the types already guarantee, or what a mock of the unit under test returns;
- **on the implementation**: the expected value is computed the way the code computes it, or it asserts
  private state, call order, or which helper ran.

The `prune-tests` skill holds the full rule: examples, when to rewrite instead, and the test-only production
code to delete along with a test.

## Going deeper

- `bun test` — <https://bun.sh/docs/cli/test>
- Matchers — <https://bun.sh/docs/test/writing>
- Mocks and spies — <https://bun.sh/docs/test/mocks>
- Dates and times in tests — <https://bun.sh/docs/test/time>
