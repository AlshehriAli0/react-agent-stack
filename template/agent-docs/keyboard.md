# Pick the keyboard component by what has to move

Four different things can happen when the keyboard opens, and each has one answer. Getting this wrong is not
a crash — it is an input sitting under the keyboard on Android while looking correct on the simulator you
tested. **Stop reading if nothing on the screen accepts text.**

`KeyboardProvider` is already mounted in `src/app/_layout.tsx`. Do not add a second one.

## Contents

- [Which one](#which-one)
- [Why the built-in one is not an option here](#why-the-built-in-one-is-not-an-option-here)
- [Moving one element](#moving-one-element)
- [A form](#a-form)
- [Something that rides the keyboard](#something-that-rides-the-keyboard)
- [What differs between the platforms](#what-differs-between-the-platforms)
- [Going deeper](#going-deeper)

## Which one

| What has to happen                                             | Use                                                     |
| -------------------------------------------------------------- | ------------------------------------------------------- |
| one element moves up, the layout is otherwise unchanged        | `rt.insets.ime` in the stylesheet — no component at all |
| a container shrinks so its own content still fits              | `KeyboardAvoidingView`                                  |
| a scrolling form keeps the focused input and its caret visible | `KeyboardAwareScrollView`                               |
| a footer, toolbar or composer rides the keyboard up            | `KeyboardStickyView`                                    |

Everything but the first comes from `react-native-keyboard-controller`.

## Why the built-in one is not an option here

React Native's `KeyboardAvoidingView` waits for `keyboardDidShow`, which Android fires _after_ the animation
has already finished, and it never subscribes to the per-frame inset callback. On iOS that is close enough
to look right. On Android it is a frame late at best.

The part that actually breaks is edge-to-edge. Expo makes every Android build edge-to-edge, and Android 16
mandates it, so the window no longer resizes itself when the IME appears. The built-in
component is still waiting for a resize that the OS has stopped doing, and the input stays under the
keyboard. The linter rejects the import and names the replacement.

## Moving one element

If the only requirement is "this sits above the keyboard", no component is involved:

```ts
const styles = StyleSheet.create((_theme, rt) => ({
  composer: (gap: number) => ({ paddingBottom: rt.insets.ime + gap }),
}));

<View style={styles.composer(0)} />;
```

Unistyles subscribes to the same per-frame Android callback the keyboard library does, so this tracks the
animation rather than jumping at the end of it, and it updates in C++ with no re-render
([`styling.md`](styling.md#the-runtime)). Reach for this first — it is already installed, it costs nothing,
and it does not wrap the tree in another view.

The function form matters: it limits the per-frame recompute to the views that call it
([`styling.md`](styling.md#the-runtime)). The one limit is old Android: the system animates IME insets from
Android 11, so below that `rt.insets.ime` jumps instead of tracking the keyboard. Where that shows, use a
component from `react-native-keyboard-controller`.

## A form

`KeyboardAwareScrollView` is not a nicer `KeyboardAvoidingView`, and the difference is the reason it exists:
it tracks the **focused input and the caret**, not just the keyboard height. That is what handles moving
between fields while the keyboard stays open, a validation message appearing and pushing an input down
behind it, and a caret that has travelled below the visible area of a multiline field. An inset cannot know
any of that, so no amount of `rt.insets.ime` gets there.

```tsx
<KeyboardAwareScrollView bottomOffset={24}>
  <TextInput ... />
</KeyboardAwareScrollView>
```

`bottomOffset` is the gap left between the keyboard and the focused input, and it is applied exactly: raise
it by 96 and the input moves up by 96. **Size it against the keyboard you can see, not the frame the OS
reports.** iOS draws the keyboard inside a rounded container that overhangs its own frame by roughly 20
points, so an offset of 24 leaves about 5 points of visible clearance — the input looks like it is sitting
behind the keyboard, and the person fixes it by scrolling by hand. `theme.space.xxxl` is the floor that
survives the overhang; go higher for a tall or multiline field.

It scrolls the minimum distance needed, which is what makes it feel like nothing happened. `KeyboardToolbar`
adds the previous/next/done bar over the keyboard, and on a form with more than about three fields it is the
difference between tabbing through and dismissing the keyboard to find the next input.

## Something that rides the keyboard

`KeyboardStickyView` translates its child by the keyboard height and leaves the layout alone — no flex pass,
no cascade through siblings. A chat composer or a submit bar pinned to the bottom is the case for it.

```tsx
<KeyboardStickyView offset={{ closed: 0, opened: 16 }}>
  <Composer />
</KeyboardStickyView>
```

`offset` takes both states, so the resting position and the raised position are set in one place rather than
by branching on whether the keyboard is open.

## What differs between the platforms

Worth knowing because it explains every bug in this area. iOS announces the keyboard before it moves, with a
duration and a curve, and animates the rest itself — two snapshots and a contract. Android exposes the IME
as a window inset with no advance notice, delivered frame by frame, and the app is responsible for keeping
up.

The consequence that catches people: the `keyboardWillShow` and `keyboardWillHide` events are iOS-only. On
Android the listener registers, never fires, and the code reads as working. The linter rejects those two
event names for that reason.

## Going deeper

- `react-native-keyboard-controller` — <https://kirillzyusko.github.io/react-native-keyboard-controller/>
- `KeyboardAwareScrollView` — <https://kirillzyusko.github.io/react-native-keyboard-controller/docs/api/components/keyboard-aware-scroll-view>
- `KeyboardProvider` and its props — <https://kirillzyusko.github.io/react-native-keyboard-controller/docs/api/keyboard-provider>
- Why Android keyboard handling is hard — <https://blog.margelo.com/deep-dive-in-keyboard-handling>
- The Unistyles mini runtime, including `insets.ime` — <https://www.unistyl.es/v3/references/mini-runtime>
