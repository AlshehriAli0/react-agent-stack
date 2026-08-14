# genie attached to bare, temporarily

`genie-react` ships in `full` and not in `bare`, so every compared number in this
eval comes from `agent-device`, which needs nothing installed in either app. This
file records a one-off exception: genie was installed into the running `bare`
fixture, measured, and removed again, on Ali's instruction.

## What was done

1. Backed up `src/app/_layout.tsx`, `package.json` and `bun.lock`.
2. `bun add -D genie-react@0.12.2`, the same version `full` ships.
3. Added `<Genie url="ws://localhost:4391/__genie/ws" appName="bare" />` to the root
   layout, with no `queryClient` because `bare` has none: it uses a plain store
   rather than TanStack Query.
4. Ran the hub from `@genie-react/cli`, which is a separate package from the runtime
   and is installed in neither arm.
5. Measured one keystroke into the search field.
6. Restored all three files and deleted the installed packages. The parked source in
   `eval/apps/bare/` was never touched, and `git status` on it is empty.

## What genie added

Exact provenance, which `agent-device` does not give:

    ProductCardListInner #2970 1x (1m 0u) - memo cache - input: mount
      - peak self 0.2ms - mount (exact) (app/index.tsx:111)
    Pressable #3078 1x (1m 0u) - input: mount
      - peak self 0.1ms - mount (exact) (product-card-list.tsx:41)

`mount (exact)` on `ProductCardListInner` is the finding. Typing one character does
not update `bare`'s product cards, it creates them, and genie names the line where
each one is allocated. Several instances mount per keystroke.

## What genie could not be used for

Its own coverage report says the run is `not comparable` with `coverage incomplete`:
2,053 commit fibers skipped, one component input scan truncated, 37 prop containers
not enumerated, 8 commit budgets exhausted, and 823 library components hidden behind
`appOnly`. Its counts are therefore a lower bound and it says so. The component and
time totals in `00-metrics.csv` come from `agent-device`, which measured both arms
the same way.

So genie is used here as a diagnosis of one arm, never as a number in a comparison.
