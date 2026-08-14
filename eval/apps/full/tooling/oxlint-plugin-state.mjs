// Legend State v3 conventions.
//
// The rule that matters most is no-assignment: writing to an observable with `=`
// is a silent no-op. The code looks right, the linter used to say nothing, and
// the value never changes.
//
// Gates fail OPEN — if the source text is unavailable the rule still runs.

import { eslintCompatPlugin } from "@oxlint/plugins";

const OBSERVABLE_FACTORIES = new Set(["observable", "useObservable"]);
const OBS = /\$$/;

// Callbacks passed to these run inside a tracking context, so a `get()` there
// subscribes and a `peek()` there deliberately does not.
const TRACKING_CALLEES = new Set(["useValue", "observe", "useObserve", "useObserveEffect", "when", "whenReady"]);

const COMPONENT_OR_HOOK = /^(?:[A-Z]|use[A-Z])/;

const isFunction = node => node?.type === "ArrowFunctionExpression" || node?.type === "FunctionExpression";

const gate = (context, ...markers) => {
  const text = context.sourceCode?.getText?.();
  return text == null || markers.some(m => text.includes(m));
};

// `count$` or `settings$.theme.color` — anything rooted at a $-suffixed name.
const rootName = node => {
  let n = node;
  while (n?.type === "MemberExpression") n = n.object;
  return n?.type === "Identifier" ? n.name : null;
};

const isObservableRef = node => {
  const root = rootName(node);
  return root != null && OBS.test(root);
};

const factoryCalled = node =>
  node?.type === "CallExpression" && node.callee?.type === "Identifier" && OBSERVABLE_FACTORIES.has(node.callee.name)
    ? node.callee.name
    : null;

const plugin = eslintCompatPlugin({
  meta: { name: "state" },
  rules: {
    "no-assignment": {
      createOnce(context) {
        return {
          before() {
            return gate(context, "$");
          },
          AssignmentExpression(node) {
            if (!isObservableRef(node.left)) return;
            const target = context.sourceCode?.getText?.(node.left) ?? "the observable";
            context.report({
              node,
              message: `Assigning to an observable is a silent no-op — the value will not change. Use \`${target}.set(...)\`, or \`.assign({...})\` to merge several fields.`,
            });
          },
          UpdateExpression(node) {
            if (!isObservableRef(node.argument)) return;
            const target = context.sourceCode?.getText?.(node.argument) ?? "the observable";
            context.report({
              node,
              message: `\`${node.operator}\` on an observable is a silent no-op. Use \`${target}.set(v => v ${node.operator[0]} 1)\`.`,
            });
          },
        };
      },
    },

    naming: {
      createOnce(context) {
        return {
          before() {
            return gate(context, "observable(", "useObservable(");
          },
          VariableDeclarator(node) {
            const factory = factoryCalled(node.init);
            if (!factory || node.id?.type !== "Identifier") return;
            if (OBS.test(node.id.name)) return;
            context.report({
              node: node.id,
              message: `Name this \`${node.id.name}$\`. The trailing \`$\` is how a reader tells an observable from a plain value, and every rule about observables keys off it.`,
            });
          },
        };
      },
    },

    "no-nested-observable": {
      createOnce(context) {
        return {
          before() {
            return gate(context, "observable(", "useObservable(");
          },
          CallExpression(node) {
            const factory = factoryCalled(node);
            if (!factory) return;
            const arg = node.arguments?.[0];
            if (!arg || !isObservableRef(arg)) return;
            context.report({
              node: arg,
              message: `Do not pass an observable to \`${factory}()\`. Reuse the existing reference — wrapping it creates a second node whose reads and writes do not reach the original.`,
            });
          },
        };
      },
    },

    // A read in JSX is only tracked when it sits inside a function the reactive
    // components call — `<Memo>{() => count$.get()}</Memo>`. Directly in the
    // container it is a plain read, so the value renders once and never updates.
    "no-untracked-get-in-jsx": {
      createOnce(context) {
        let fnDepth = 0;
        let containers;
        const enter = () => {
          fnDepth++;
        };
        const exit = () => {
          fnDepth--;
        };

        return {
          before() {
            fnDepth = 0;
            containers = [];
            return gate(context, ".get()");
          },
          FunctionDeclaration: enter,
          "FunctionDeclaration:exit": exit,
          FunctionExpression: enter,
          "FunctionExpression:exit": exit,
          ArrowFunctionExpression: enter,
          "ArrowFunctionExpression:exit": exit,

          JSXExpressionContainer() {
            containers.push(fnDepth);
          },
          "JSXExpressionContainer:exit"() {
            containers.pop();
          },

          CallExpression(node) {
            if (containers.length === 0) return;
            if (fnDepth !== containers[containers.length - 1]) return;

            const callee = node.callee;
            if (callee?.type !== "MemberExpression" || callee.property?.name !== "get") return;
            if (!isObservableRef(callee.object)) return;

            const target = context.sourceCode?.getText?.(callee.object) ?? "the observable";
            context.report({
              node,
              message: `A \`get()\` here is a plain read, not a subscription — this renders the first value and never updates. Read it with \`useValue(${target})\` at the top of the component, or wrap the fragment in \`<Memo>\` so the read happens inside a tracking context.`,
            });
          },
        };
      },
    },

    // The mirror of the rule above: inside a selector, peek() is the one read
    // that does not subscribe, so the component never re-renders for it.
    "no-peek-in-selector": {
      createOnce(context) {
        let selectors;
        let depth;

        return {
          before() {
            selectors = new WeakSet();
            depth = 0;
            return gate(context, ".peek()");
          },
          CallExpression(node) {
            if (node.callee?.type === "Identifier" && TRACKING_CALLEES.has(node.callee.name)) {
              const arg = node.arguments?.[0];
              if (isFunction(arg)) selectors.add(arg);
            }

            if (depth === 0) return;
            const callee = node.callee;
            if (callee?.type !== "MemberExpression" || callee.property?.name !== "peek") return;
            if (!isObservableRef(callee.object)) return;

            const target = context.sourceCode?.getText?.(callee.object) ?? "the observable";
            context.report({
              node,
              message: `\`peek()\` never subscribes, so this selector will not re-run when the value changes and the component keeps rendering the first one. Use \`${target}.get()\` here, and keep \`peek()\` for handlers and async work.`,
            });
          },
          ArrowFunctionExpression(node) {
            if (selectors.has(node)) depth++;
          },
          "ArrowFunctionExpression:exit"(node) {
            if (selectors.has(node)) depth--;
          },
          FunctionExpression(node) {
            if (selectors.has(node)) depth++;
          },
          "FunctionExpression:exit"(node) {
            if (selectors.has(node)) depth--;
          },
        };
      },
    },

    "no-object-selector": {
      createOnce(context) {
        return {
          before() {
            return gate(context, "useValue");
          },
          CallExpression(node) {
            if (node.callee?.name !== "useValue") return;

            const arg = node.arguments?.[0];
            if (!isFunction(arg)) return;

            const kind =
              arg.body?.type === "ObjectExpression" ? "object" : arg.body?.type === "ArrayExpression" ? "array" : null;
            if (kind == null) return;

            context.report({
              node: arg.body,
              message: `This selector returns a new ${kind} every time it runs, so its identity always differs and the component re-renders on every store change. Return the primitive that decides the render, or call \`useValue\` once per field.`,
            });
          },
        };
      },
    },

    "no-observable-in-component": {
      createOnce(context) {
        let componentDepth;
        const enter = name => {
          if (typeof name === "string" && COMPONENT_OR_HOOK.test(name)) componentDepth++;
        };
        const exit = name => {
          if (typeof name === "string" && COMPONENT_OR_HOOK.test(name)) componentDepth--;
        };

        return {
          before() {
            componentDepth = 0;
            return gate(context, "observable(");
          },
          FunctionDeclaration(node) {
            enter(node.id?.name);
          },
          "FunctionDeclaration:exit"(node) {
            exit(node.id?.name);
          },
          VariableDeclarator(node) {
            if (isFunction(node.init)) enter(node.id?.name);
          },
          "VariableDeclarator:exit"(node) {
            if (isFunction(node.init)) exit(node.id?.name);
          },

          CallExpression(node) {
            if (componentDepth === 0) return;
            if (node.callee?.type !== "Identifier" || node.callee.name !== "observable") return;

            context.report({
              node,
              message:
                "`observable()` here creates a new observable on every render, so nothing that read the previous one is listening to this one. Use `useObservable()` for component-lifetime state, or move the observable to a store in src/stores and import it.",
            });
          },
        };
      },
    },

    "no-react-mirror": {
      createOnce(context) {
        return {
          before() {
            return gate(context, "useState");
          },
          CallExpression(node) {
            if (node.callee?.type !== "Identifier" || node.callee.name !== "useState") return;
            const arg = node.arguments?.[0];
            if (arg?.type !== "CallExpression") return;
            const callee = arg.callee;
            if (callee?.type !== "MemberExpression") return;
            const method = callee.property?.name;
            if (method !== "get" && method !== "peek") return;
            if (!isObservableRef(callee.object)) return;
            context.report({
              node,
              message:
                "Do not seed React state from an observable. There must be one owner: read it with `useValue(...)` where it renders, and keep the observable as the only source of truth.",
            });
          },
        };
      },
    },
  },
});

export default plugin;
