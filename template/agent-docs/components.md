# Compose the pieces; do not configure one component to be six things

A component with `isThread`, `isEditing` and `showActions` has eight possible states, four of which nobody
meant to exist. The fix is composition, not a better boolean: smaller pieces the caller arranges, and a
provider holding whatever state they share.

This is the doc for the shape of a component: what it exports, what it takes, what the caller arranges.
Hooks, effects, and where a value is read are [`react.md`](react.md).

## Contents

- [The ladder](#the-ladder)
- [Explicit variants](#explicit-variants)
- [Compound components](#compound-components)
- [Children, not render props](#children-not-render-props)
- [Lift the state into a provider](#lift-the-state-into-a-provider)
- [state, actions, meta](#state-actions-meta)
- [Props](#props)
- [Going deeper](#going-deeper)

## The ladder

When a component needs to do something slightly different, work down this list and stop at the first rung
that holds:

1. **Pass different children.** No new prop.
2. **Make a second named component** that composes the same parts differently.
3. **Add a variant prop** with a closed set of string values.
4. **Add a boolean** — and only when it genuinely toggles one independent thing that every caller
   understands, like `disabled`.

Almost everything that reaches rung 4 belonged on rung 1 or 2.

## Explicit variants

```tsx
<ThreadComposer channelId={id} />
<EditMessageComposer messageId={id} />
```

versus

```tsx
<Composer isThread isEditing={false} channelId={id} showAttachments />
```

The first pair say what they render; the second requires reading the implementation to find out. Each variant
is a small file composing the shared pieces, so when threads go away you delete `ThreadComposer` instead of
auditing eight screens that pass `isThread`.

## Compound components

For anything with slots — a button with an icon and a label, a card with a header, a composer with a footer
— export the parts and let the caller arrange them:

```tsx
<Composer.Frame>
  <Composer.Header />
  <Composer.Input />
  <Composer.Footer>
    <Composer.Formatting />
    <Composer.Submit />
  </Composer.Footer>
</Composer.Frame>
```

The parts read shared state from a context rather than taking it as props, so adding a piece does not thread
a prop through three levels, and leaving one out is just not writing it.

The context has no sensible default, so it starts `null` and one hook narrows it. Doing that once is what
keeps a non-null assertion — which the gate rejects — out of every part. A `.tsx` file may not define a
hook and `src/components/` holds only files that render, so the context and its hook sit together in
`src/hooks/use-composer.ts`:

```ts
export const ComposerContext = createContext<ComposerContextValue | null>(null);

export const useComposer = () => {
  const value = use(ComposerContext);
  if (value === null) throw new Error("Composer parts must render inside Composer.Provider");
  return value;
};
```

A `.tsx` file holds one component. A compound family is the exception: the parts share
`composer.tsx` and leave it as one namespace object.

```tsx
export const Composer = { Provider, Frame, Header, Input, Footer, Submit };
```

Text is a part too: a button that takes text is `Button` plus `Button.Text`, not `Button` with
`typeof children === "string"` in it.

## Children, not render props

`children` over `renderHeader`, `renderFooter`, `renderActions`. A render prop earns its place only when the
parent has to _supply_ something the child cannot know — the item in a list row is the honest example.

## Lift the state into a provider

When a sibling needs a component's state — a dialog's Cancel button that has to know whether the form is
dirty, a footer counter outside the frame — move the state into a provider that wraps both. The provider
boundary is what matters, not the visual nesting: anything inside it can read the state, wherever it sits on
screen.

```tsx
<Composer.Provider>
  <Dialog>
    <Composer.Frame>
      <Composer.Input />
    </Composer.Frame>
    <MessagePreview />
    <DialogActions>
      <CancelButton />
      <SubmitButton />
    </DialogActions>
  </Dialog>
</Composer.Provider>
```

## state, actions, meta

Give the context three parts and the UI stops caring where the state comes from:

```tsx
interface ComposerContextValue {
  state: ComposerState;
  actions: ComposerActions;
  meta: ComposerMeta;
}
```

`state` is what renders. `actions` are the functions that change it. `meta` is everything else the pieces
need — refs, ids, configuration.

The pieces consume that interface. The provider is the only file that knows whether the state is `useState`,
an observable, or synced from a server, so swapping a local draft for a synced one is a second provider with
none of the UI changing:

```tsx
<ForwardMessageProvider>{composedUI}</ForwardMessageProvider>
<ChannelProvider channelId={id}>{composedUI}</ChannelProvider>
```

Split a context that mixes something changing every keystroke with something changing once a session
([`react.md`](react.md#where-a-value-is-read)).

## Props

Name a prop for what it _is_, not for what the component should do with it. `variant="danger"` outlives
`isRed`.

A prop that only ever takes one value, or that no caller passes, goes. Two props always passed together are
one prop.

Give each look a variant rather than accepting a `style` prop as an escape hatch: `style` moves the decision
to the caller, and then there is no answer to what the component looks like.

## Going deeper

- Passing props and children — <https://react.dev/learn/passing-props-to-a-component>
- Sharing state between components — <https://react.dev/learn/sharing-state-between-components>
- Passing data deeply with context — <https://react.dev/learn/passing-data-deeply-with-context>
- Extracting state into a reducer plus context — <https://react.dev/learn/scaling-up-with-reducer-and-context>
- React 19 release notes — <https://react.dev/blog/2024/12/05/react-19>
