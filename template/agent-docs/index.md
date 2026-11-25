# Docs index

One row per doc, naming the words that mean you should open it. Match it against the request **before you
answer**, not only before you edit: most turns end in a plan or a question, and a plan made without the row
is the same mistake. Nothing opens this for you, so a missed row is a bug `bun verify` cannot catch.

**Match twice.** First against the words in the request. Then again against your own plan, because most
requests name none of these: the moment you decide the feature needs a scrolling collection, a network call,
a value that survives a relaunch, a value two screens share, a new component, a picture, a field to type in,
or something that moves, that decision is the trigger.

Both passes end at the bottom of the table, not at the first row that matches: go down all fourteen and
answer yes or no to each. "Show my saved recipes" names none of them, needs four, and the row you were going
to skip is the fourth.

**Most requests match no row, and looking is the whole job.**

Adding one: one topic per file, a row here in the same change, and **When** written as words that appear in a
request rather than an edit nobody has made yet. Depth beyond one file becomes a folder whose `index.md` is
both the primary doc and the router, because a partial read already returns the top of a file. If a
command could check it, it is a rule and does not belong here.

| Open this                           | Open it when the request says                                                                                                                                                                                                                                                                                                                                  |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `agent-docs/components.md`          | building a new component, a button, a card, a form, a variant, a prop, a design system, or a component that has grown too many options                                                                                                                                                                                                                         |
| `agent-docs/react.md`               | two screens or a panel and a list that must show the same thing, agreeing immediately rather than on close, a count or total beside the things it counts, a value that will not update or is one step behind, a re-render, something that jumps or settles after it first appears, an effect, state, derived values, memoising, context, or the React Compiler |
| `agent-docs/performance/index.md`   | something feeling slow, janky, laggy or stuttering, dropped frames, a slow launch, lazy loading or code splitting, staying smooth with hundreds or thousands of things, app size, memory growing, or a typing delay                                                                                                                                            |
| `agent-docs/performance/threads.md` | a gesture, a drag, a scroll handler, an animated style, a worklet, `runOnJS`, `scheduleOnRN` or `scheduleOnUI`, a shared value React must follow, work on another thread, or a background runtime                                                                                                                                                              |
| `agent-docs/styling.md`             | how something looks: colour, spacing, how dark mode looks, a font, text clipping, a shadow, a gradient, a corner, or right-to-left layout                                                                                                                                                                                                                      |
| `agent-docs/client-state/index.md`  | a toggle, a filter, a selection, a session, a form value, settings that must still be there next launch, or anything shared between screens that is not from the server                                                                                                                                                                                        |
| `agent-docs/server-state/index.md`  | fetching, an API, caching, refetching, invalidating, saving, an optimistic update, offline, a loading state, logging in, a token, a 401, or an error the user sees                                                                                                                                                                                             |
| `agent-docs/lists/index.md`         | a list, a feed, a grid, a chat, scrolling, flicker or blank rows while scrolling, or a row showing the wrong data                                                                                                                                                                                                                                              |
| `agent-docs/animation/index.md`     | an animation, a transition, a gesture, a swipe, a drag, reordering or rearranging something, a bounce, a sheet the user drags, or anything that should feel smooth                                                                                                                                                                                             |
| `agent-docs/native-ui.md`           | navigation, tabs, a header, a menu, an alert, an icon, an image, a photo, an avatar, a modal or a sheet the system presents, or making something look native                                                                                                                                                                                                   |
| `agent-docs/keyboard.md`            | anything the user types into: a text input, a form, a search field, a comment, a review, a message, signing up, the keyboard covering something, or a screen that scrolls while typing                                                                                                                                                                         |
| `agent-docs/structure.md`           | where a file goes, naming something, splitting a component, or logic complex enough to want a home of its own                                                                                                                                                                                                                                                  |
| `agent-docs/testing/index.md`       | a test, trying it on a device, whether it feels right, checking or proving a finished feature, and before building logic with a failure mode                                                                                                                                                                                                                   |
| `agent-docs/ship.md`                | building, releasing, the App Store, TestFlight, an update, OTA, a crash only on a released build, an environment variable that differs per build, or upgrading Expo                                                                                                                                                                                            |

The installed types on disk settle any disagreement between a doc and reality. Every doc ends with links to
the official documentation for what it covers, and this stack moves faster than any model's training data.
