# A lot of behaviour behind a small interface, in the fewest files that works

`AGENTS.md` says which folder each kind of code belongs in. This doc is for code that has grown enough to
want a home of its own. The answer, almost always: one folder, one barrel, one small set of exported
functions, everything else private to it.

## Contents

- [Modules](#modules)
- [What the interface actually includes](#what-the-interface-actually-includes)
- [Where the seams already are](#where-the-seams-already-are)
- [When to split](#when-to-split)
- [One source of truth](#one-source-of-truth)
- [Naming](#naming)
- [Modelling with types](#modelling-with-types)
- [Going deeper](#going-deeper)

## Modules

A module is anything with an interface and an implementation — a function, a folder, a subsystem. Depth is
how much behaviour a caller gets per thing they have to learn: `src/api/lib/client.ts` hides auth headers,
timeouts, retry with backoff, error normalisation, body parsing and URL building behind `api.get`,
`api.post` and three more.

Three questions when the shape is unclear:

- **The deletion test.** Imagine inlining the module into its callers. If complexity disappears, it was a
  pass-through and should go. If it reappears in five places, the module was earning its keep.
- **Does anything actually vary here?** One implementation behind an interface is a hypothetical seam. Two
  is a real one.
- **Design it twice.** Sketch a deliberately different interface before committing, two lines each, not in
  code. The first shape tends to mirror the implementation already in mind, which is how a module ends up
  exporting its own internal steps.

The interface is also the test surface. A test that has to reach past the exported functions means the
module is drawn in the wrong place: export what is being tested, or merge the module back.

## What the interface actually includes

Everything a caller has to know to use it correctly, beyond the types: call order, failure behaviour, cost,
what must already have happened. The type checker sees none of it, so design it out — a module that needs
`configure()` first configures itself on first use, or the two calls become one function. If a doc comment is
required to use the module safely, fix the interface.

## Where the seams already are

This project already places its four:

| Seam                 | What sits behind it                                          |
| -------------------- | ------------------------------------------------------------ |
| `src/api/lib/`       | the network: headers, retries, timeouts, error normalisation |
| `src/api/<feature>`  | one feature's requests, keys, queries and mutations          |
| `src/lib/storage.ts` | persistence, and the only place a native storage API appears |
| `src/modules/<x>/`   | logic complex enough to have its own tests                   |

New logic goes behind one of those or becomes a new one, so a retry policy or a storage key format changes
in one place.

## When to split

Split a component when the split isolates an update, clarifies who owns what, or creates a real subscription
boundary. A second component goes in its own file unless it belongs to a compound family
([`components.md`](components.md#compound-components)). Under the lint's line cap, length alone is no reason
to split: two files that must be read together are worse than one long one.

Logic complex enough to deserve tests — a decision, a retry, a queue, a state machine, anything with a
failure mode — becomes a module in `src/modules/<name>/` with a `test/` folder inside it. That is also the
trigger for reading [`testing/index.md`](testing/index.md).

## One source of truth

Read the authoritative copy at the point of use; a synchronising effect is the wrong fix
([`react.md`](react.md#state)). The copies that happen here: a store field into `useState`, a query result
into a store (which then survives the refetch that changed it), and a derived value into state. A default
written in two files is about to be two different values.

## Naming

Files are `kebab-case.ts`, one exported concept each, named after what it is: `format-error.ts`,
`use-theme-sync.ts`, `posts.requests.ts`.

Pick one word per concept and use it in the code, the folder name, and the prompts you write. A thing that is
a "post" here and an "article" there means every search finds half of it.

## Modelling with types

Make the illegal state unrepresentable. `{ type: "header"; title: string } | { type: "photo"; url: string }`
cannot be a header with a url; `{ type: string; title?: string; url?: string }` can, and every consumer then
needs a check that the type system could have done.

## Going deeper

- TypeScript handbook, narrowing and unions — <https://www.typescriptlang.org/docs/handbook/2/narrowing.html>
- `satisfies`, for typing a literal without widening it — <https://www.typescriptlang.org/docs/handbook/release-notes/typescript-4-9.html>
- Expo Router file conventions — <https://docs.expo.dev/router/basics/layout/>
