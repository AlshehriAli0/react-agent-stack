// Legend List contracts.
//
// Four of these catch SILENT failures — a list that renders nothing, a row
// showing the wrong item, a remount that discards every cached measurement, and
// a recycling pool shared between two layouts. None of them error at runtime.
//
// Every rule gates on the source text first, so a file with no list in it is
// skipped before its AST is walked. Gates fail OPEN.

import { eslintCompatPlugin } from "@oxlint/plugins";

const LIST = "LegendList";

const gate = (context, marker) => {
  const text = context.sourceCode?.getText?.();
  return text == null || text.includes(marker);
};

const textOf = (context, node) => context.sourceCode?.getText?.(node) ?? "";

const elementName = node => {
  const name = node.openingElement?.name;
  return name?.type === "JSXIdentifier" ? name.name : null;
};

const attributes = node => node.openingElement?.attributes ?? [];

const attributeNamed = (node, wanted) =>
  attributes(node).find(a => a.type === "JSXAttribute" && a.name?.name === wanted);

const hasSpread = node => attributes(node).some(a => a.type === "JSXSpreadAttribute");

const expressionOf = attribute => {
  const value = attribute?.value;
  return value?.type === "JSXExpressionContainer" ? value.expression : null;
};

const isFunction = node => node?.type === "ArrowFunctionExpression" || node?.type === "FunctionExpression";

const keyName = prop =>
  prop.key?.type === "Identifier" ? prop.key.name : prop.key?.type === "Literal" ? String(prop.key.value) : null;

const isCreateCall = node =>
  node.callee?.type === "MemberExpression" &&
  node.callee.object?.name === "StyleSheet" &&
  node.callee.property?.name === "create";

const objectHasFlex = node =>
  node?.type === "ObjectExpression" && node.properties.some(p => p.type === "Property" && keyName(p) === "flex");

const rendersRealChild = node =>
  (node.children ?? []).some(
    child =>
      child.type === "JSXElement" ||
      child.type === "JSXFragment" ||
      (child.type === "JSXText" && child.value.trim() !== "") ||
      (child.type === "JSXExpressionContainer" && child.expression?.type !== "JSXEmptyExpression"),
  );

const plugin = eslintCompatPlugin({
  meta: { name: "legend-list" },
  rules: {
    "required-props": {
      createOnce(context) {
        return {
          before() {
            return gate(context, LIST);
          },
          JSXElement(node) {
            if (elementName(node) !== LIST || hasSpread(node)) return;

            if (!attributeNamed(node, "keyExtractor")) {
              context.report({
                node: node.openingElement,
                message:
                  "Add `keyExtractor` returning something that identifies the item. Without one the list falls back to the index, which attaches cached measurements and recycled row state to whatever is currently in that position — the cause of a row showing the previous row's data after a prepend.",
              });
            }

            if (!attributeNamed(node, "recycleItems")) {
              context.report({
                node: node.openingElement,
                message:
                  "Add `recycleItems` — it is where most of the list's speed comes from on native. If the row genuinely cannot be recycled, pass `recycleItems={false}` deliberately and say which part of the row required it. See docs/lists/recycling.md.",
              });
            }
          },
        };
      },
    },

    "no-index-key-extractor": {
      createOnce(context) {
        return {
          before() {
            return gate(context, "keyExtractor");
          },
          JSXAttribute(node) {
            if (node.name?.name !== "keyExtractor") return;

            const fn = expressionOf(node);
            if (!isFunction(fn)) return;

            const indexParam = fn.params?.[1];
            if (indexParam?.type !== "Identifier") return;
            if (!new RegExp(`\\b${indexParam.name}\\b`).test(textOf(context, fn.body))) return;

            context.report({
              node: fn,
              message:
                "Return something that identifies the item, not its position. Legend List hangs cached sizes and recycled row state off this key, so an index key means one prepend re-points every cached measurement at the wrong item: rows show the wrong data and the scroll position jumps.",
            });
          },
        };
      },
    },

    "no-remount-key": {
      createOnce(context) {
        return {
          before() {
            return gate(context, LIST);
          },
          JSXElement(node) {
            if (elementName(node) !== LIST) return;
            const key = attributeNamed(node, "key");
            if (!key) return;

            context.report({
              node: key,
              message:
                "A changing `key` remounts the list and throws away every measurement, cached size and scroll position. To re-initialise for a different dataset, pass `dataKey` instead — it does the same job inside the list, without the remount.",
            });
          },
        };
      },
    },

    "no-inline-extra-data": {
      createOnce(context) {
        return {
          before() {
            return gate(context, "extraData");
          },
          JSXAttribute(node) {
            if (node.name?.name !== "extraData") return;

            const value = expressionOf(node);
            const kind =
              value?.type === "ObjectExpression" ? "object" : value?.type === "ArrayExpression" ? "array" : null;
            if (kind == null) return;

            context.report({
              node: value,
              message: `This ${kind} is a new reference on every render, so every mounted row re-evaluates every time the parent renders — which is what \`extraData\` is for, and not what you meant. Pass the primitive that actually changed, or hoist the ${kind} if it is stable.`,
            });
          },
        };
      },
    },

    "no-mixed-children": {
      createOnce(context) {
        return {
          before() {
            return gate(context, LIST);
          },
          JSXElement(node) {
            if (elementName(node) !== LIST) return;
            if (!attributeNamed(node, "data")) return;
            if (!rendersRealChild(node)) return;

            context.report({
              node: node.openingElement,
              message:
                "Use either `data` with `renderItem`, or children mode. Passing both is unsupported and fails silently: one of the two is ignored and which one is not guaranteed.",
            });
          },
        };
      },
    },

    // The stylesheet is usually declared below the component, so the styles are
    // collected across the whole file and the report happens at the end.
    "no-flex-in-content-container": {
      createOnce(context) {
        let flexStyles;
        let candidates;

        return {
          before() {
            flexStyles = new Set();
            candidates = [];
            return gate(context, "contentContainerStyle");
          },
          CallExpression(node) {
            if (!isCreateCall(node)) return;
            const arg = node.arguments?.[0];
            const object =
              arg?.type === "ObjectExpression"
                ? arg
                : isFunction(arg) && arg.body?.type === "ObjectExpression"
                  ? arg.body
                  : null;
            if (!object) return;

            for (const prop of object.properties) {
              if (prop.type !== "Property" || prop.computed) continue;
              const name = keyName(prop);
              if (name != null && objectHasFlex(prop.value)) flexStyles.add(name);
            }
          },
          JSXAttribute(node) {
            if (node.name?.name !== "contentContainerStyle") return;

            const value = expressionOf(node);
            if (objectHasFlex(value)) {
              candidates.push({ node, named: null });
              return;
            }
            if (value?.type === "MemberExpression" && value.object?.name === "styles") {
              candidates.push({ node, named: value.property?.name });
            }
          },
          "Program:exit"() {
            for (const { node, named } of candidates) {
              if (named != null && !flexStyles.has(named)) continue;

              context.report({
                node,
                message:
                  "`flex` belongs on `style`, not on `contentContainerStyle`. Here it makes the scrolled content size to the viewport, so the list measures as zero height and renders nothing — a blank screen with no error. Use `contentContainerStyle` for padding inside the content.",
              });
            }
          },
        };
      },
    },

    "typed-items-need-item-type": {
      createOnce(context) {
        return {
          before() {
            return gate(context, LIST);
          },
          JSXElement(node) {
            if (elementName(node) !== LIST || hasSpread(node)) return;
            if (attributeNamed(node, "getItemType")) return;

            const renderItem = attributeNamed(node, "renderItem");
            const fn = expressionOf(renderItem);
            if (!isFunction(fn)) return;
            if (!/\bitem\.type\b/.test(textOf(context, fn.body))) return;

            context.report({
              node: node.openingElement,
              message:
                "This row branches on `item.type`, so add `getItemType={item => item.type}`. Without it every layout shares one recycling pool and a header is handed to a photo row, which rebuilds most of the tree on reuse — the opposite of what recycling is for. It is also what makes a mixed list estimate well: the list keeps a measured-size average per type, so with one pool every unmeasured row gets one average of three different shapes.",
            });
          },
        };
      },
    },

    "no-inline-render-item-props": {
      createOnce(context) {
        let depth = 0;
        return {
          before() {
            depth = 0;
            return gate(context, "renderItem");
          },
          JSXAttribute(node) {
            if (node.name?.name === "renderItem") {
              depth++;
              return;
            }
            if (depth === 0) return;

            const value = node.value;
            if (value?.type !== "JSXExpressionContainer") return;

            const kind =
              value.expression?.type === "ObjectExpression"
                ? "object"
                : value.expression?.type === "ArrayExpression"
                  ? "array"
                  : null;
            if (kind == null) return;

            context.report({
              node: value,
              message: `This ${kind} is a new reference on every render, so the row can never be skipped and typing anywhere on the screen re-renders every visible row. Pass \`item\` or its primitive fields and build the ${kind} inside the row, or hoist it to module scope if it is static.`,
            });
          },
          "JSXAttribute:exit"(node) {
            if (node.name?.name === "renderItem") depth--;
          },
        };
      },
    },

    "no-scrollview-map": {
      createOnce(context) {
        return {
          before() {
            return gate(context, "ScrollView");
          },
          JSXElement(node) {
            const name = node.openingElement?.name;
            const rendered =
              name?.type === "JSXIdentifier"
                ? name.name
                : name?.type === "JSXMemberExpression"
                  ? `${name.object?.name}.${name.property?.name}`
                  : null;
            if (rendered !== "ScrollView" && rendered !== "Animated.ScrollView") return;

            for (const child of node.children ?? []) {
              if (child.type !== "JSXExpressionContainer") continue;
              const call = child.expression;
              if (call?.type !== "CallExpression") continue;
              if (call.callee?.type !== "MemberExpression" || call.callee.property?.name !== "map") continue;

              context.report({
                node: child,
                message:
                  "Use LegendList from '@legendapp/list/react-native' instead. A ScrollView mounts every child up front, so a list of 200 rows mounts 200 components to show ten — the memory and the mount time are both paid whether or not anything is on screen.",
              });
              return;
            }
          },
        };
      },
    },
  },
});

export default plugin;
