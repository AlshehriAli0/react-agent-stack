// React Native and data-layer correctness rules.
//
// Ported from the GritQL set these apps run under Biome. Kept as pure AST work
// with almost no source-text reads, so the per-file cost is a few node visits.
// List contracts live in oxlint-plugin-legend-list.mjs.
//
// Every rule gates on source text first: a file that cannot contain a violation
// is skipped before its AST is walked. Gates fail OPEN — if the text is
// unavailable the rule still runs, because a missed gate costs milliseconds and
// a wrong gate costs correctness.

import { eslintCompatPlugin } from "@oxlint/plugins";

const KEY_FACTORY_CALLEES = new Set(["queryOptions", "infiniteQueryOptions"]);

const TEXTLESS_CONTAINERS = new Set([
  "View",
  "Animated.View",
  "ScrollView",
  "Animated.ScrollView",
  "Pressable",
  "SafeAreaView",
  "KeyboardAvoidingView",
  "TouchableOpacity",
]);

const SCROLL_HANDLERS = new Set(["onScroll", "onScrollBeginDrag", "onScrollEndDrag", "onMomentumScrollEnd"]);

const SETTER_CALL = /\bset[A-Z]\w*\s*\(/;
const RETURNS_NULL = /\breturn\s+null\b/;
const BARE_FETCH = /\bfetch\s*\(/;

const gate = (context, ...markers) => {
  const text = context.sourceCode?.getText?.();
  return text == null || markers.some(m => text.includes(m));
};

const textOf = (context, node) => context.sourceCode?.getText?.(node) ?? "";

const COMPONENT_NAME = /^[A-Z]/;
const REACT_FUNCTION_NAME = /^(?:[A-Z]|use[A-Z])/;

// A function expression only has a name through what it is assigned to, and an
// anonymous one cannot be hoisted by a rule anyway.
const boundName = (node, parent) => {
  if (node.type === "FunctionDeclaration") return node.id?.name ?? null;
  if (parent?.type === "VariableDeclarator" && parent.id?.type === "Identifier") return parent.id.name;
  return null;
};

const isFunctionNode = node =>
  node?.type === "FunctionDeclaration" ||
  node?.type === "FunctionExpression" ||
  node?.type === "ArrowFunctionExpression";

const enclosingReactFunction = ancestors => {
  for (let index = ancestors.length - 1; index >= 0; index--) {
    const candidate = ancestors[index];
    if (!isFunctionNode(candidate)) continue;
    const name = boundName(candidate, ancestors[index - 1]);
    if (name !== null && REACT_FUNCTION_NAME.test(name)) return candidate;
  }
  return null;
};

const isWithin = (scope, ancestor) => {
  for (let current = scope; current != null; current = current.upper) {
    if (current === ancestor) return true;
  }
  return false;
};

const MEMO_HOOKS = new Set(["useMemo", "useCallback"]);

// `memo` only from a bare call or off `React`, so a `cache.memo(...)` on some
// unrelated object is not mistaken for the React one.
const memoCalleeName = node => {
  const callee = node.callee;
  if (callee?.type === "Identifier") {
    if (MEMO_HOOKS.has(callee.name) || callee.name === "memo") return callee.name;
    return null;
  }
  if (callee?.type !== "MemberExpression" || callee.computed === true) return null;
  if (callee.object?.name !== "React") return null;
  const property = callee.property?.name;
  return MEMO_HOOKS.has(property) || property === "memo" ? property : null;
};

// One pass over the source, then a binary search per call site, so a large file
// with several memos does not re-scan itself once per report.
const lineFinder = text => {
  const starts = [0];
  for (let index = 0; index < text.length; index++) {
    if (text.charCodeAt(index) === 10) starts.push(index + 1);
  }

  return offset => {
    let low = 0;
    let high = starts.length - 1;
    while (low < high) {
      const mid = (low + high + 1) >> 1;
      if ((starts[mid] ?? 0) <= offset) low = mid;
      else high = mid - 1;
    }
    return low;
  };
};

const isBareLengthRead = node =>
  node?.type === "MemberExpression" && node.computed !== true && node.property?.name === "length";

// `a && b && <X/>` parses left-associatively, so the operands are collected by
// walking the left spine. Reporting happens only from the outermost node, whose
// last operand is the JSX; an inner node's last operand is not, so it returns
// early and nothing is reported twice.
const flattenAndChain = (node, operands = []) => {
  if (node?.type === "LogicalExpression" && node.operator === "&&") {
    flattenAndChain(node.left, operands);
    operands.push(node.right);
    return operands;
  }
  operands.push(node);
  return operands;
};

const rendersJsx = node => node?.type === "JSXElement" || node?.type === "JSXFragment";

const elementName = node => {
  const name = node.openingElement?.name;
  if (name?.type === "JSXIdentifier") return name.name;
  if (name?.type === "JSXMemberExpression") return `${name.object?.name}.${name.property?.name}`;
  return null;
};

const propertyName = prop =>
  prop.key?.type === "Identifier" ? prop.key.name : prop.key?.type === "Literal" ? String(prop.key.value) : null;

const isFunction = node => node?.type === "ArrowFunctionExpression" || node?.type === "FunctionExpression";

const attributeFunction = attribute => {
  const value = attribute?.value;
  if (value?.type !== "JSXExpressionContainer") return null;
  return isFunction(value.expression) ? value.expression : null;
};

const plugin = eslintCompatPlugin({
  meta: { name: "react-native" },
  rules: {
    "no-leaked-jsx-and": {
      createOnce(context) {
        return {
          LogicalExpression(node) {
            if (node.operator !== "&&") return;

            const operands = flattenAndChain(node);
            const rendered = operands[operands.length - 1];
            if (!rendersJsx(rendered)) return;

            for (let index = 0; index < operands.length - 1; index++) {
              const guard = operands[index];
              if (!isBareLengthRead(guard)) continue;

              context.report({
                node: guard,
                message:
                  'This renders the number 0 when the array is empty, and a bare number outside <Text> is a hard crash in React Native: "Text strings must be rendered within a <Text> component". Compare it instead — `items.length > 0 && ...` — or coerce it with `!!items.length && ...`.',
              });
            }
          },
        };
      },
    },

    "no-bare-jsx-text": {
      createOnce(context) {
        return {
          JSXElement(node) {
            const name = elementName(node);
            if (name == null || !TEXTLESS_CONTAINERS.has(name)) return;

            for (const child of node.children ?? []) {
              if (child.type !== "JSXText") continue;
              if (child.value.trim() === "") continue;

              context.report({
                node: child,
                message: `A string cannot be a direct child of \`${name}\` — React Native crashes with "Text strings must be rendered within a <Text> component". Wrap it in the Text primitive from '@/components/ui/text'.`,
              });
              return;
            }
          },
        };
      },
    },

    // TurboImage decodes at the source resolution unless told otherwise, so a
    // 4000px photo in a 100pt avatar costs ~48MB of decoded pixels per row.
    "turbo-image-needs-resize": {
      createOnce(context) {
        return {
          before() {
            return gate(context, "TurboImage");
          },
          JSXElement(node) {
            if (elementName(node) !== "TurboImage") return;
            const attributes = node.openingElement?.attributes ?? [];
            if (attributes.some(a => a.type === "JSXSpreadAttribute")) return;
            if (attributes.some(a => a.type === "JSXAttribute" && a.name?.name === "resize")) return;

            context.report({
              node: node.openingElement,
              message:
                "Add `resize={n}`, where n is the width in points this image is actually drawn at. Without it TurboImage decodes at the source resolution, so a 4000px photo in a 100pt avatar holds roughly 48MB of decoded pixels — and a list of them is how the app gets killed for memory on a mid-range device.",
            });
          },
        };
      },
    },

    "turbo-image-needs-cache-policy": {
      createOnce(context) {
        return {
          before() {
            return gate(context, "TurboImage");
          },
          JSXElement(node) {
            if (elementName(node) !== "TurboImage") return;
            const attributes = node.openingElement?.attributes ?? [];
            if (attributes.some(a => a.type === "JSXSpreadAttribute")) return;
            if (attributes.some(a => a.type === "JSXAttribute" && a.name?.name === "cachePolicy")) return;

            context.report({
              node: node.openingElement,
              message:
                'Add `cachePolicy="dataCache"`. Without it the image is re-fetched over the network every cold start, so a feed the user has already scrolled costs its bandwidth again and shows placeholders on a slow connection.',
            });
          },
        };
      },
    },

    // Image is for a local `require`d asset. A `uri` on it is a network image on
    // the one component with no disk cache and no decode sizing.
    "no-remote-uri-in-local-image": {
      createOnce(context) {
        return {
          before() {
            return gate(context, "source");
          },
          JSXElement(node) {
            const name = elementName(node);
            if (name !== "Image" && name !== "Animated.Image") return;

            for (const attribute of node.openingElement?.attributes ?? []) {
              if (attribute.type !== "JSXAttribute" || attribute.name?.name !== "source") continue;

              const value = attribute.value;
              if (value?.type !== "JSXExpressionContainer") continue;
              if (value.expression?.type !== "ObjectExpression") continue;

              const uri = value.expression.properties.find(p => p.type === "Property" && propertyName(p) === "uri");
              if (!uri) continue;

              context.report({
                node: attribute,
                message:
                  "A remote image goes through TurboImage from 'react-native-turbo-image', with `resize` and `cachePolicy=\"dataCache\"`. React Native's Image has no disk cache and no decode sizing, so it re-downloads on every cold start and decodes at full resolution. Keep Image for a local `require`d asset.",
              });
              return;
            }
          },
        };
      },
    },

    // React Native's KeyboardAvoidingView listens for `keyboardDidShow`, which
    // Android fires after the animation has finished, and it never subscribes to
    // WindowInsetsAnimationCallback. This app is edge-to-edge, where the window
    // no longer resizes itself, so the built-in one leaves content under the
    // keyboard rather than merely being a frame late.
    "keyboard-avoiding-view-from-react-native": {
      createOnce(context) {
        return {
          before() {
            return gate(context, "KeyboardAvoidingView");
          },
          ImportDeclaration(node) {
            if (node.source?.value !== "react-native") return;

            for (const specifier of node.specifiers ?? []) {
              if (specifier.type !== "ImportSpecifier") continue;
              if (specifier.imported?.name !== "KeyboardAvoidingView") continue;

              context.report({
                node: specifier,
                message:
                  "Import `KeyboardAvoidingView` from 'react-native-keyboard-controller' instead — same props, and it follows the keyboard per frame. This app is edge-to-edge, so the built-in one leaves the input sitting under the keyboard on Android rather than just animating a frame late. For a scrolling form use `KeyboardAwareScrollView`, and for something that only has to move, `rt.insets.ime` in the stylesheet needs no component at all.",
              });
            }
          },
        };
      },
    },

    // `keyboardWillShow` and `keyboardWillHide` are iOS-only. On Android the
    // listener is registered, never fires, and the code reads as working.
    "no-keyboard-will-events": {
      createOnce(context) {
        return {
          before() {
            return gate(context, "keyboardWill");
          },
          Literal(node) {
            if (node.value !== "keyboardWillShow" && node.value !== "keyboardWillHide") return;

            context.report({
              node,
              message: `\`${node.value}\` is an iOS-only event: on Android the listener is registered and never fires, so whatever it drives silently does nothing on half your users' devices. Drive the animation from \`rt.insets.ime\`, which is per-frame on both platforms, or use a component from 'react-native-keyboard-controller'.`,
            });
          },
        };
      },
    },

    "no-scroll-position-state": {
      createOnce(context) {
        return {
          before() {
            return gate(context, "onScroll");
          },
          JSXAttribute(node) {
            const name = node.name?.name;
            if (typeof name !== "string" || !SCROLL_HANDLERS.has(name)) return;

            const fn = attributeFunction(node);
            if (!fn || !SETTER_CALL.test(textOf(context, fn.body))) return;

            context.report({
              node,
              message:
                "Scroll fires every frame, so setting state here re-renders the screen every frame. Use `useAnimatedScrollHandler` with a shared value when it drives an animation, or a ref when nothing renders from it.",
            });
          },
        };
      },
    },

    "no-inline-query-keys": {
      createOnce(context) {
        let insideKeyFactory = 0;

        return {
          before() {
            insideKeyFactory = 0;
            return gate(context, "queryKey");
          },

          CallExpression(node) {
            if (KEY_FACTORY_CALLEES.has(node.callee?.name)) insideKeyFactory++;
          },
          "CallExpression:exit"(node) {
            if (KEY_FACTORY_CALLEES.has(node.callee?.name)) insideKeyFactory--;
          },

          Property(node) {
            if (insideKeyFactory > 0) return;
            if (node.key?.name !== "queryKey") return;
            if (node.value?.type !== "ArrayExpression") return;

            context.report({
              node: node.value,
              message:
                "Define this key in the feature's key factory and reference it, rather than writing the array here. A literal at a call site is how one typo becomes two caches for the same data, and it leaves invalidation with nothing stable to match on. Put it in src/api/<feature>/<feature>.keys.ts inside queryOptions(), then spread that: `useQuery({ ...postQueries.list() })`.",
            });
          },
        };
      },
    },

    "no-fetch-in-query-fn": {
      createOnce(context) {
        return {
          before() {
            return gate(context, "queryFn", "mutationFn");
          },
          Property(node) {
            const key = propertyName(node);
            if (key !== "queryFn" && key !== "mutationFn") return;
            if (!BARE_FETCH.test(textOf(context, node.value))) return;

            context.report({
              node: node.value,
              message:
                "Call a typed function from <feature>.requests.ts instead. A bare fetch here skips the client in src/api/lib/client.ts, so it sends no auth header, applies no timeout, never retries a 429 or a 5xx, and throws a raw Response rather than an ApiError.",
            });
          },
        };
      },
    },

    "next-page-param-undefined": {
      createOnce(context) {
        return {
          before() {
            return gate(context, "getNextPageParam");
          },
          Property(node) {
            if (propertyName(node) !== "getNextPageParam") return;
            if (!RETURNS_NULL.test(textOf(context, node.value))) return;

            context.report({
              node: node.value,
              message:
                "Return `undefined` to mean there are no more pages. `null` is a valid page param, so returning it tells the query the next cursor is null and the list keeps fetching forever.",
            });
          },
        };
      },
    },

    "no-derived-state-effect": {
      createOnce(context) {
        return {
          before() {
            return gate(context, "useEffect");
          },
          CallExpression(node) {
            if (node.callee?.name !== "useEffect") return;

            const body = node.arguments?.[0];
            if (!isFunction(body) || body.body?.type !== "BlockStatement") return;

            const statements = body.body.body ?? [];
            if (statements.length === 0) return;

            const onlySetters = statements.every(
              statement =>
                statement.type === "ExpressionStatement" &&
                statement.expression?.type === "CallExpression" &&
                statement.expression.callee?.type === "Identifier" &&
                /^set[A-Z]/.test(statement.expression.callee.name),
            );
            if (!onlySetters) return;

            context.report({
              node,
              message:
                "Compute this during render instead. An effect that only sets state renders once with the stale value and again with the right one, and the two can drift apart. Delete the state and the effect and assign the expression to a `const`.",
            });
          },
        };
      },
    },

    // A named function inside a component that reads nothing from it is a
    // function that happens to be written there. At module scope it is created
    // once for the process instead of once per render, it needs no memoisation
    // to keep a stable identity, and it can be tested without rendering
    // anything. Scope analysis decides it, so a single captured value — a prop,
    // a piece of state, a hook result — is enough to leave it alone.
    "hoist-stateless-function": {
      createOnce(context) {
        const check = node => {
          const ancestors = context.sourceCode?.getAncestors?.(node) ?? [];
          const name = boundName(node, ancestors.at(-1));
          if (name === null || COMPONENT_NAME.test(name)) return;

          const component = enclosingReactFunction(ancestors);
          if (component === null) return;

          const scope = context.sourceCode?.getScope?.(node);
          const componentScope = context.sourceCode?.getScope?.(component);
          if (scope == null || componentScope == null) return;

          for (const reference of scope.through ?? []) {
            if (isWithin(reference.resolved?.scope, componentScope)) return;
          }

          context.report({
            node,
            message: `\`${name}\` reads nothing from the component around it, so move it to module scope. There it is created once rather than on every render, its identity is stable without memoising anything, and a test can call it without rendering. If it should have read a prop or a piece of state, that is the bug this is pointing at.`,
          });
        };

        return {
          FunctionDeclaration: check,
          FunctionExpression: check,
          ArrowFunctionExpression: check,
        };
      },
    },

    // The React Compiler memoises everything it can and the gate fails on a
    // bailout, so a hand-written memo is normally either redundant or a fight
    // with it. The compiler cannot see two things, which is why this is not a
    // flat ban: how many times a list row will render, and what is expensive.
    // Both are claims a person makes, so the rule asks for the claim in writing.
    "no-manual-memo": {
      createOnce(context) {
        let calls;

        return {
          before() {
            calls = [];
            return gate(context, "useMemo", "useCallback", "memo");
          },
          CallExpression(node) {
            const name = memoCalleeName(node);
            if (name !== null) calls.push({ node, name });
          },
          "Program:exit"() {
            if (calls.length === 0) return;

            const text = context.sourceCode?.getText?.() ?? "";
            const lineOf = lineFinder(text);
            const justified = new Set();

            for (const comment of context.sourceCode?.getAllComments?.() ?? []) {
              if (!/^why:/i.test(comment.value.trim())) continue;
              for (let line = lineOf(comment.start); line <= lineOf(comment.end); line++) justified.add(line);
            }

            for (const { node, name } of calls) {
              const line = lineOf(node.start);
              if (justified.has(line) || justified.has(line - 1)) continue;

              context.report({
                node,
                message: `The React Compiler already memoises this, and \`bun verify\` fails on a bailout, so a hand-written \`${name}\` is usually fighting it rather than helping. Two cases earn one, because the compiler cannot see either: something rendered per row in a list, and a computation or component heavy enough that you measured it. Keep it by writing a \`why:\` comment on the line above saying which one this is.`,
              });
            }
          },
        };
      },
    },

    "hoist-intl": {
      createOnce(context) {
        let functionDepth = 0;
        const enter = () => {
          functionDepth++;
        };
        const exit = () => {
          functionDepth--;
        };

        return {
          before() {
            functionDepth = 0;
            return gate(context, "Intl.");
          },
          FunctionDeclaration: enter,
          "FunctionDeclaration:exit": exit,
          FunctionExpression: enter,
          "FunctionExpression:exit": exit,
          ArrowFunctionExpression: enter,
          "ArrowFunctionExpression:exit": exit,

          NewExpression(node) {
            if (functionDepth === 0) return;
            const callee = node.callee;
            if (callee?.type !== "MemberExpression" || callee.object?.name !== "Intl") return;

            context.report({
              node,
              message: `Move this to module scope. Constructing \`Intl.${callee.property?.name}\` parses locale data and builds lookup tables every time, which is far more expensive than it looks in a component that renders per row.`,
            });
          },
        };
      },
    },
  },
});

export default plugin;
