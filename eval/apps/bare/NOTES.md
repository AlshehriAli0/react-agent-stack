# Decisions made while building this

The brief left a lot of the "how" open on purpose. Here's what was decided and why, so it's on record instead of just living in code.

## Data

- **Catalog**: [dummyjson.com/products](https://dummyjson.com/docs/products) — free, no key, ~194 products with title/price/thumbnail/images/description. Chosen because it's a real, live, public API rather than fabricated data, and its `limit=0` param returns the whole catalog in one request.
- **Whole catalog loaded once, upfront** (`src/services/products-api.ts`, `src/stores/products-store.ts`), cached to `AsyncStorage`, then sliced client-side for infinite scroll and filtered client-side for search. This is the one decision that shapes everything else:
  - List/grid switching can't refetch because there's nothing left to fetch — both views read the same in-memory array.
  - Search has no lag and never "restarts" the list because it's a synchronous filter over data that's already there, run through `useDeferredValue` so keystrokes never wait on it.
  - "Keep loading more as I go" is simulated by revealing 24 more of the already-loaded array per scroll-to-end, rather than by real network pagination — the user-visible behavior is the same, it's just backed by one request instead of N.
  - The catalog is small enough (194 items, ~a few hundred KB of JSON) that this is cheap. It would not scale to a catalog of 100k+ items — at that point you'd want real server-side search/pagination and would lose the "no refetch on view switch" property, or need a smarter cache.

## Search narrowing / restoring position

- Typing filters in place; clearing the search restores the exact scroll offset you were at before you started typing (`src/hooks/use-scroll-memory.ts`), rather than resetting to the top. List and grid each remember their own offset independently, and neither view ever unmounts when you switch between them (`display: none` instead of conditional rendering), so switching modes doesn't lose your place either.

## Opening a product

- The Reanimated 4 shared-element API (`sharedTransitionTag`) is explicitly documented as **experimental / not recommended for production** (tab-navigator caveats, iOS transition bugs). Instead, the tapped card's on-screen rect is measured (`measureInWindow`) and stored (`src/stores/transition-store.ts`); the detail screen animates its hero image from that exact rect to full width using Reanimated `interpolate`, so it reliably looks like it grew out of the tapped item without depending on an experimental feature.

## Favorites ("kept" list)

- Lives in a **persistent bottom sheet** (`@gorhom/bottom-sheet`) you drag up from a summary bar (count + running total) — this is both the "its own place with what they add up to" requirement and the "pull up a panel from the bottom that I can scroll inside" requirement; one surface satisfies both rather than building two.
- **Local storage is the source of truth** (`AsyncStorage`) and is written synchronously on every change — favorites survive overnight/relaunch with zero dependency on the network.
- **Online sync is best-effort on top of that.** No real backend was in scope, so a minimal reference sync server is included (`server/index.js` — plain Node, no dependencies, single shared record, no auth) — see the README for how to run it. If it's unreachable, the app shows *"Couldn't save online — kept safe on this device"* (or an offline-specific message) and retries when connectivity returns; it never rolls back or clears what's kept locally. Treat this server as a stand-in for a real per-account backend, not a production sync service.
- **Drag-to-reorder under a search filter**: dragging only ever reorders the currently-filtered subsequence; releasing splices that new relative order back into the full list, leaving every non-matching item exactly where it was (`src/utils/reorder.ts`). Built as a small custom component (`src/components/sortable-list.tsx`) on top of Reanimated + Gesture Handler rather than a third-party drag-list library, since those are frequently a version or two behind Reanimated 4 / RN's new architecture and this stack is very new (RN 0.86, Reanimated 4.5).
- Reordering is handle-based (drag the ≡ icon, not the whole row) so it doesn't fight with the sheet's own drag-to-expand gesture or normal scrolling.

## Motion

- List/grid insertions and reorders use Reanimated layout animations (`FadeInUp` + `LinearTransition`) so items slide into place; the favorites drag list animates position with `withTiming` for the same reason. The bottom sheet's own snap animation is the library's default spring, which is also a slide, not a snap.

## Offline

- `@react-native-community/netinfo` drives a banner: if there's a cache, it says so and keeps browsing from it; if there's nothing cached yet, it says so plainly instead of spinning forever.

## Smaller calls

- Icons are plain Unicode glyphs (♡ ♥ ✕ ☰ ▦) instead of an icon library — one less dependency to keep in sync with this stack's version, and no platform-specific icon-set gaps to work around.
- The old starter's demo screens/tabs (`explore.tsx`, tab navigation, the walkthrough components) were removed rather than kept alongside the real app, since the brief describes a single-purpose app, not a starter kit with an extra demo tab.

## Related products + live-everywhere favoriting

- **"Others like it"** on the product detail screen (`src/components/related-products.tsx`) is same-category products from the already-loaded catalog, excluding the current item, capped at 12 — no extra network call, consistent with the "whole catalog loaded once" decision above. Shown in a horizontal row below the description, inside a `ScrollView` (the detail sheet's content wasn't scrollable before; it needed to be once a row of cards could push it past one screen).
- **Favoriting from that row shows up instantly everywhere** (the row itself, the grid/list behind the modal, the sheet) for free, by construction: every card component reads `isFavorite` from the one shared `useFavoritesStore`, so there's no local copy of favorite state anywhere to fall out of sync, and no "refresh" step needed. This also means removing a favorite from the sheet while it's open over the list updates the list in the same tick — same shared store, same reasoning.
- **The product detail screen never conditions its own rendering on favorite status** — the product comes from the products catalog store, not the favorites store. So a product going in or out of the kept list (from anywhere: this screen's own heart, the related row, the sheet, or a remote sync overwriting the local list) never blanks or closes the screen you're looking at; only the heart icon's fill state changes.

## Favorites conflict handling

- **Last-write-wins by timestamp**, both ways: on `hydrate()`, whichever of local/remote has the higher `updatedAt` wins outright (already true before this pass) — but the comparison now re-reads live state (`get()`) right before applying it, not a value captured before the `await`. Without that, a favorite tapped while the remote fetch was still in flight could get silently overwritten by a stale remote snapshot the instant it landed. Same fix applied to the outbound sync path (below).
- **"Nothing was lost" messaging**: when hydrate resolves a real conflict (remote and local disagreed and one had to give way), a one-line reassurance — "Synced from your other device — nothing was lost" or "Your latest changes are saved — nothing was lost" — shows in the sheet's summary bar for a few seconds (`reconcileNote` in `favorites-store.ts`). It only fires when the two sides actually differed, not on every ordinary hydrate.
- **A save in flight can no longer be overtaken by a stale response**: outbound syncs used to fire on a timer with no guard against overlap, so a slow, older request could resolve after a newer one and — since the old server just overwrote unconditionally — leave the server holding stale data even though the UI (driven only by local user actions, never by sync responses) still looked right. Fixed with a single-flight runner (`runSync` in `favorites-store.ts`): at most one PUT is ever in flight; a change that arrives mid-request just marks "run again," and the next run always reads state fresh, so the server converges on whatever was picked last regardless of network ordering. `server/index.js`'s `PUT /favorites` also now rejects (and echoes back) anything older than what it already has, as a second line of defense for the case where two devices genuinely write at once.

## Known limitations

- Gesture interactions (drag-to-reorder, drag-to-expand-sheet) were exercised through static export/typecheck/lint and manual code review, not on a live simulator/device — no simulator was available in this environment. Worth a manual pass on-device before shipping, particularly for gesture arbitration between the sortable list's drag handles and the bottom sheet's own pan gesture.
- The sync server is single-user/no-auth by design (see above) — fine for this brief, not for multiple real users.
- One pre-existing lint finding (`src/hooks/use-color-scheme.web.ts`, a `setState`-in-effect hydration guard) ships with the original Expo starter template and was left untouched — it predates this work and isn't part of the feature set built here.
- The related-products row and the favorites conflict/race handling were exercised end-to-end via `expo start --web` driven with Playwright (no simulator available here either) — favoriting from the related row, removing from an open sheet, a hydrate-time conflict, and a stale/out-of-order sync write were all driven and screenshotted, not just typechecked. Native-only gesture/layout details (horizontal `FlatList` inside the detail sheet's `ScrollView` on iOS/Android) are still worth a manual on-device pass, per the limitation above.
