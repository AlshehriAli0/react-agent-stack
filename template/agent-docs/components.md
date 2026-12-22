# Compose the pieces; do not configure one component to be six things

A component with `isThread`, `isEditing` and `showActions` has eight possible states, four of which nobody
meant to exist, and every one of them is a branch someone has to read. The fix is never a better boolean.
It is composition: smaller pieces the caller arranges, and a provider holding whatever state they share.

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
- [React 19 shapes](#react-19-shapes)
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

The first pair say what they render. The second requires reading the implementation to find out. Each
variant is a small file that composes the shared pieces, so there is no duplication — only names.

This also makes deletion possible. When threads go away, `ThreadComposer` goes away. Removing `isThread`
from a component that eight screens pass means auditing eight screens.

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

The call site now shows the whole structure. Nothing is hidden behind a conditional you have to go and look
up.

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

The throw turns a part rendered outside its provider into a named error on the first render instead of a
crash reading a property of `null` somewhere further in. The namespace object is what makes the call site
read as one thing.

A component that accepts either a string or a node for the same prop has to guess what it was handed. A
button that takes text is `Button` plus `Button.Text`, not `Button` with `typeof children === "string"` in
it.

## Children, not render props

`children` over `renderHeader`, `renderFooter`, `renderActions`. Children read in the order they render,
compose naturally, and need no callback signature to understand.

A render prop earns its place only when the parent has to _supply_ something the child cannot know — the
item in a list row is the honest example. Passing static JSX through a function is a callback that exists to
avoid writing children.

## Lift the state into a provider

State that lives inside a component can only be reached from inside it. The moment a sibling needs it — a
dialog's Cancel button that has to know whether the form is dirty, a footer counter outside the frame — you
are threading refs and callbacks upward.

Put the state in a provider component that wraps both. The provider boundary is what matters, not the visual
nesting: anything inside the provider can read the state, wherever it sits on screen.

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

The pieces consume that interface. The provider decides whether the state is `useState`, an observable, or
synced from a server, and it is the only file that knows. Swapping a local draft for a synced one becomes a
second provider, with none of the UI changing:

```tsx
<ForwardMessageProvider>{composedUI}</ForwardMessageProvider>
<ChannelProvider channelId={id}>{composedUI}</ChannelProvider>
```

`actions` in a context is the same shape as the actions object beside a store in
[`client-state/index.md`](client-state/index.md) — state and the writes to it, named separately — so there is one
answer to "how do I change this" everywhere in the app.

A context value re-renders every consumer that reads it, so keep `state` narrow, and split a context that
mixes something changing every keystroke with something changing once a session.

## Props

Name a prop for what it _is_, not for what the component should do with it. `variant="danger"` outlives
`isRed`.

Prefer a closed union to a string: `"sm" | "md" | "lg"` catches the typo, `string` does not.

A prop that only ever takes one value is not a prop. A prop no caller passes is dead. A prop that is always
passed with the same other prop is one prop.

Do not accept a `style` prop as an escape hatch for a component that should have had a variant. It moves the
decision to the caller and there is then no answer to what the component looks like.

## React 19 shapes

`<Context value={...}>` replaces `<Context.Provider value={...}>`.

`ref` is an ordinary prop — `function Input({ ref, ...props })` — and `use(Context)` replaces
`useContext`. Both `forwardRef` and `useContext` are restricted imports, so the linter names the
replacement at the line.

## Going deeper

- Passing props and children — <https://react.dev/learn/passing-props-to-a-component>
- Sharing state between components — <https://react.dev/learn/sharing-state-between-components>
- Passing data deeply with context — <https://react.dev/learn/passing-data-deeply-with-context>
- Extracting state into a reducer plus context — <https://react.dev/learn/scaling-up-with-reducer-and-context>
- React 19 release notes — <https://react.dev/blog/2024/12/05/react-19>
