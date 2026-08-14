// Reanimated and worklet conventions.
//
// Three of these catch SILENT failures: `.value` opts the component out of the
// React Compiler, an animated style on a plain View applies once and then never
// updates, and an uncapped `interpolate` keeps extrapolating past its range.
//
// Every rule gates on source text first, so a file with no animation in it is
// skipped before its AST is walked.

import { eslintCompatPlugin } from "@oxlint/plugins";

const SHARED_VALUE_FACTORIES = new Set(["useSharedValue", "useDerivedValue", "makeMutable"]);

const LAYOUT_PROPS = new Set([
  "width",
  "height",
  "minWidth",
  "minHeight",
  "maxWidth",
  "maxHeight",
  "top",
  "left",
  "right",
  "bottom",
  "flex",
  "flexBasis",
  "padding",
  "paddingTop",
  "paddingBottom",
  "paddingLeft",
  "paddingRight",
  "paddingHorizontal",
  "paddingVertical",
  "margin",
  "marginTop",
  "marginBottom",
  "marginLeft",
  "marginRight",
  "marginHorizontal",
  "marginVertical",
]);

const gate = (context, ...markers) => {
  const text = context.sourceCode?.getText?.();
  return text == null || markers.some(m => text.includes(m));
};

const declaredFrom = (node, factories) => {
  if (node.init?.type !== "CallExpression") return null;
  const callee = node.init.callee;
  if (callee?.type !== "Identifier" || !factories.has(callee.name)) return null;
  return node.id?.type === "Identifier" ? node.id.name : null;
};

const keyName = prop =>
  prop.key?.type === "Identifier" ? prop.key.name : prop.key?.type === "Literal" ? String(prop.key.value) : null;

const elementName = node => {
  const name = node.openingElement?.name;
  if (name?.type === "JSXIdentifier") return name.name;
  if (name?.type === "JSXMemberExpression") return `${name.object?.name}.${name.property?.name}`;
  return null;
};

const plugin = eslintCompatPlugin({
  meta: { name: "animation" },
  rules: {
    "no-shared-value-dot-value": {
      createOnce(context) {
        let names;
        return {
          before() {
            names = new Set();
            return gate(context, "useSharedValue", "useDerivedValue", "makeMutable");
          },
          VariableDeclarator(node) {
            const name = declaredFrom(node, SHARED_VALUE_FACTORIES);
            if (name) names.add(name);
          },
          MemberExpression(node) {
            if (node.computed || node.property?.name !== "value") return;
            if (node.object?.type !== "Identifier" || !names.has(node.object.name)) return;
            context.report({
              node,
              message: `Use \`${node.object.name}.get()\` and \`.set()\` instead of \`.value\`. The React Compiler cannot track property access on a shared value, so \`.value\` silently opts this component out of compilation — and \`bun verify\` fails on the bailout.`,
            });
          },
        };
      },
    },

    "gpu-properties-only": {
      createOnce(context) {
        let depth = 0;
        return {
          before() {
            depth = 0;
            return gate(context, "useAnimatedStyle");
          },
          CallExpression(node) {
            if (node.callee?.name === "useAnimatedStyle") depth++;
          },
          "CallExpression:exit"(node) {
            if (node.callee?.name === "useAnimatedStyle") depth--;
          },
          Property(node) {
            if (depth === 0) return;
            const key = keyName(node);
            if (key == null || !LAYOUT_PROPS.has(key)) return;
            context.report({
              node,
              message: `Animating \`${key}\` recalculates layout on every frame. Animate \`transform\` and \`opacity\` instead — a panel that grows is \`scaleY\` with \`transformOrigin\`, and a thing that slides is \`translateY\`.`,
            });
          },
        };
      },
    },

    "animated-style-needs-animated-component": {
      createOnce(context) {
        let names;
        return {
          before() {
            names = new Set();
            return gate(context, "useAnimatedStyle");
          },
          VariableDeclarator(node) {
            if (node.init?.type !== "CallExpression") return;
            if (node.init.callee?.name !== "useAnimatedStyle") return;
            if (node.id?.type === "Identifier") names.add(node.id.name);
          },
          JSXElement(node) {
            if (names.size === 0) return;
            const name = elementName(node);
            if (name == null || name.startsWith("Animated.")) return;

            for (const attribute of node.openingElement?.attributes ?? []) {
              if (attribute.type !== "JSXAttribute" || attribute.name?.name !== "style") continue;
              const value = attribute.value;
              if (value?.type !== "JSXExpressionContainer") continue;

              const expression = value.expression;
              const referenced =
                expression?.type === "Identifier" && names.has(expression.name)
                  ? expression.name
                  : expression?.type === "ArrayExpression"
                    ? expression.elements.find(el => el?.type === "Identifier" && names.has(el.name))?.name
                    : null;

              if (referenced == null) continue;

              context.report({
                node: attribute,
                message: `\`${referenced}\` is an animated style, so this has to be \`Animated.${name}\`. On a plain \`${name}\` the style is applied once at mount and then never updates again — nothing errors, the thing just does not move.`,
              });
            }
          },
        };
      },
    },

    "interpolate-needs-clamp": {
      createOnce(context) {
        return {
          before() {
            return gate(context, "interpolate");
          },
          CallExpression(node) {
            if (node.callee?.name !== "interpolate") return;
            if (node.arguments?.length !== 3) return;
            context.report({
              node,
              message:
                "Pass `Extrapolation.CLAMP` as the fourth argument. Without it `interpolate` keeps going past the ends of the input range, so a scroll offset of 400 on a [0, 100] range carries the output well past where you meant it to stop.",
            });
          },
        };
      },
    },
  },
});

export default plugin;
