# A lot of behaviour behind a small interface, in the fewest files that works

Most code belongs in the folder its kind belongs in, and `AGENTS.md` says which. This doc is for the harder
question: when something has grown enough to want a home of its own, what shape should that home be.

The answer, almost always: one folder, one barrel, one small set of exported functions, everything else
private to it.

## Contents

- [Modules](#modules)
- [What the interface actually includes](#what-the-interface-actually-includes)
- [Where the seams already are](#where-the-seams-already-are)
- [When to split](#when-to-split)
- [When not to abstract](#when-not-to-abstract)
- [One source of truth](#one-source-of-truth)
- [Naming](#naming)
- [Modelling with types](#modelling-with-types)
- [Going deeper](#going-deeper)

## Modules

A module is anything with an interface and an implementation — a function, a folder, a subsystem. Depth is
how much behaviour a caller gets per thing they have to learn.

`src/api/lib/client.ts` is the example in this project. Its interface is `api.get`, `api.post`, and three
more; behind that sit auth headers, timeouts, retry with backoff, error normalisation, body parsing, and
URL building. Nobody calling `api.get<Post[]>("/posts")` needs to know any of it, and when the retry policy
changes it changes in one place.

The opposite shape — six exported functions that each forward to one other function — is a module you have
to learn all of to use any of.

Three questions when the shape is unclear:

**The deletion test.** Imagine deleting the module and inlining it into its callers. If complexity
disappears, it was a pass-through and should go. If the same complexity reappears in five places, it was
earning its keep.

**Does anything actually vary here?** One implementation behind an interface is a hypothetical seam. Two is
a real one. Writing the interface before the second implementation exists means guessing at the shape and
being wrong.

**What would a deliberately different interface look like?** Sketch the second one before committing to the
first, in two lines each, not in code. The first shape anyone thinks of tends to mirror the implementation
they already had in mind, which is exactly how a module ends up exporting its own internal steps.

The interface is also the test surface. If a test has to reach past the exported functions to check
something, the module is drawn in the wrong place — either the thing being tested should be exported, or it
should not be a separate module.

## What the interface actually includes

Not just the type signature. Everything a caller has to know to use it correctly: what order things must be
called in, what happens on failure, what it costs, what it assumes has already happened.

That matters because those facts are invisible to the type checker, so every one of them is a rule someone
has to remember. "Call `configure()` first" is a bug waiting for the second caller — either the module
configures itself on first use, or the two calls are one function. "This throws on a 404 but returns
`undefined` on a 500" is the kind of thing that survives until it reaches a user.

The shortest version: if a doc comment is required to use the module safely, the interface is wrong, not the
comment.

## Where the seams already are

This project already places its four:

| Seam                 | What sits behind it                                          |
| -------------------- | ------------------------------------------------------------ |
| `src/api/lib/`       | the network: headers, retries, timeouts, error normalisation |
| `src/api/<feature>`  | one feature's requests, keys, queries and mutations          |
| `src/lib/storage.ts` | persistence, and the only place a native storage API appears |
| `src/modules/<x>/`   | logic complex enough to have its own tests                   |

New logic goes behind one of those or becomes a new one. What it does not do is grow a fifth path to the
same place — a component calling `fetch` directly, or a screen reading storage, is a seam bypassed, and the
cost shows up the day the retry policy or the storage key format changes.

## When to split

Split a component when the split isolates an update, clarifies who owns what, or creates a real subscription
boundary. A parent that re-renders for a reason its expensive child does not care about is two components
that are currently one.

A second component goes in its own file unless it belongs to a compound family
([`components.md`](components.md#compound-components)). Length alone is no reason to split. Two files that must be read together are worse than one file that is
long, and a component folder that has grown its own `utils/` and `lib/` has usually invented a second copy
of the project's structure rather than solving anything.

Logic complex enough to deserve tests — a decision, a retry, a queue, a state machine, anything with a
failure mode — becomes a module in `src/modules/<name>/` with a `test/` folder inside it. That is also the trigger
for reading [`testing/index.md`](testing/index.md).

## When not to abstract

The cost of an abstraction is paid by everyone who reads through it, so it has to remove real duplication or
clarify real ownership. Three things that fail that test regularly:

- A wrapper that exists to preserve a shape you already control. Change the callers.
- A configuration option, parameter, or fallback path with exactly one caller. Inline the value.
- A helper used once. Inline it where the decision is actually made, so the policy reads in one place.

Prefer deleting to adding, and prefer changing a caller to adding a compatibility layer. There is no
external consumer of this code; the only contract is the one you are looking at.

## One source of truth

Two places holding the same value will disagree, and the bug is always reported as "it shows the wrong
number sometimes".

The three shapes that cause it here: a store field copied into `useState` on mount, which then ignores every
later write; a query result copied into a store, which then survives a refetch that changed it; and a value
derived once into state instead of computed during render. In each case the fix is to read the one that is
authoritative at the point of use, not to add a synchronising effect — see [`react.md`](react.md).

The same rule applies to configuration. A default written in two files is a default that is about to be two
different values.

## Naming

Files are `kebab-case.ts`, one exported concept each, named after what it is: `format-error.ts`,
`use-theme-sync.ts`, `posts.requests.ts`.

Pick one word per concept and use it in the code, the folder name, and the prompts you write. When the same
word appears everywhere, an agent finds the right file on the first search; when a thing is a "post" here
and an "article" there, every search finds half of it.

Observables end in `$`. That is not decoration — every state lint rule keys off it.

## Modelling with types

Make the illegal state unrepresentable, and most defensive code disappears with it.

A discriminated union beats a bag of optional fields. `{ type: "header"; title: string } | { type: "photo";
url: string }` cannot be a header with a url; `{ type: string; title?: string; url?: string }` can, and every
consumer then needs a check that the type system could have done.

Type a store, a config, or a payload with an explicit interface rather than inferring from a literal.
Inference widens `"system"` to `string`, and a typo then compiles.

`any` is banned and so is a non-null `!`, because both of them turn a compile-time question into a runtime
crash on someone's phone. When a value genuinely might not be there, `unknown` plus a narrowing check says
so honestly. Where data crosses the network boundary, `parse` on the request is the honest version of the
type parameter you would otherwise be asserting.

## Going deeper

- TypeScript handbook, narrowing and unions — <https://www.typescriptlang.org/docs/handbook/2/narrowing.html>
- `satisfies`, for typing a literal without widening it — <https://www.typescriptlang.org/docs/handbook/release-notes/typescript-4-9.html>
- Expo Router file conventions — <https://docs.expo.dev/router/basics/layout/>
