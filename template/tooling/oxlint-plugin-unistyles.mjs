// react-native-unistyles conventions.
//
// Two of these catch SILENT failures — a spread style and a raw hex both render
// fine and simply stop reacting to the theme. The rest are ordinary style rules.
//
// Every rule uses createOnce + a before() text gate: a file that cannot contain
// a violation is skipped before its AST is walked. JS plugin cost is per file,
// not per rule, so skipping files is the only lever that matters.
// Gates fail OPEN — if the source text is unavailable the rule still runs,
// because a missed gate costs milliseconds and a wrong gate costs correctness.

import { eslintCompatPlugin } from "@oxlint/plugins";

const MARGIN = /^margin($|Top$|Bottom$|Left$|Right$|Start$|End$|Horizontal$|Vertical$)/;
const LEGACY_SHADOW = new Set(["shadowColor", "shadowOffset", "shadowOpacity", "shadowRadius", "elevation"]);
const HEX = /^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const CSS_COLOR = /^(?:rgba?|hsla?|color)\(/i;

// Spacing and type scale only. Everything else a style can hold numerically —
// flex, opacity, zIndex, borderWidth, aspectRatio — has no token and no reason
// for one. `margin` is covered by no-margin.
const TOKENISED = new Set([
  "padding",
  "paddingTop",
  "paddingBottom",
  "paddingLeft",
  "paddingRight",
  "paddingStart",
  "paddingEnd",
  "paddingHorizontal",
  "paddingVertical",
  "gap",
  "rowGap",
  "columnGap",
  "borderRadius",
  "borderTopLeftRadius",
  "borderTopRightRadius",
  "borderBottomLeftRadius",
  "borderBottomRightRadius",
  "fontSize",
  "lineHeight",
]);

const CREATE_MARKER = "StyleSheet.create";
const STYLE_PROP_MARKER = "style=";

const keyName = prop =>
  prop.key?.type === "Identifier" ? prop.key.name : prop.key?.type === "Literal" ? String(prop.key.value) : null;

const isCreateCall = node =>
  node.callee?.type === "MemberExpression" &&
  node.callee.object?.name === "StyleSheet" &&
  node.callee.property?.name === "create";

const gate = (context, marker) => {
  const text = context.sourceCode?.getText?.();
  return text == null || text.includes(marker);
};

// `styles.x` or a bare `styles` — the two shapes a spread of a stylesheet takes.
const isStyleRef = node =>
  node?.type === "Identifier"
    ? node.name === "styles"
    : node?.type === "MemberExpression" && node.object?.name === "styles";

// The object literal a create() call ultimately returns, through either form:
// create({...}), create(theme => ({...})), or create(theme => { return {...} }).
const createdObject = node => {
  const arg = node.arguments?.[0];
  if (!arg) return null;
  if (arg.type === "ObjectExpression") return arg;
  if (arg.type !== "ArrowFunctionExpression" && arg.type !== "FunctionExpression") return null;
  if (arg.body?.type === "ObjectExpression") return arg.body;
  if (arg.body?.type !== "BlockStatement") return null;
  const ret = arg.body.body?.find(s => s.type === "ReturnStatement");
  return ret?.argument?.type === "ObjectExpression" ? ret.argument : null;
};

// Rules that only apply inside StyleSheet.create(). Shared depth tracking tells
// each one whether it is currently inside one; depth resets per file in before().
const scoped = visit => ({
  createOnce(context) {
    let depth = 0;
    const inside = () => depth > 0;
    return {
      before() {
        depth = 0;
        return gate(context, CREATE_MARKER);
      },
      CallExpression(node) {
        if (isCreateCall(node)) depth++;
      },
      "CallExpression:exit"(node) {
        if (isCreateCall(node)) depth--;
      },
      ...visit(context, inside),
    };
  },
});

const SPREAD_MESSAGE =
  "Never spread a style. Compose with an array — `[styles.a, styles.b]` — because spreading reads the object once and breaks the Unistyles C++ proxy, so the style silently stops reacting to the theme.";

const plugin = eslintCompatPlugin({
  meta: { name: "unistyles" },
  rules: {
    "no-as-const": scoped((context, inside) => ({
      TSAsExpression(node) {
        if (
          inside() &&
          node.typeAnnotation?.type === "TSTypeReference" &&
          node.typeAnnotation.typeName?.name === "const"
        ) {
          context.report({
            node,
            message: "Drop `as const` inside StyleSheet.create — the typed create already narrows literals.",
          });
        }
      },
    })),

    "no-margin": scoped((context, inside) => ({
      Property(node) {
        const k = keyName(node);
        if (inside() && k && MARGIN.test(k)) {
          context.report({
            node,
            message: `Use \`gap\` on the parent or \`padding\` instead of \`${k}\`. Margin escapes the child's box and leaves stray space when the first or last child is removed.`,
          });
        }
      },
    })),

    "no-legacy-shadow": scoped((context, inside) => ({
      Property(node) {
        const k = keyName(node);
        if (inside() && k && LEGACY_SHADOW.has(k)) {
          context.report({
            node,
            message: `Use \`boxShadow\` instead of legacy \`${k}\`. One CSS-shaped value replaces the iOS shadow* / Android elevation split and matches what a designer pastes from Figma.`,
          });
        }
      },
    })),

    "no-hardcoded-color": scoped((context, inside) => ({
      Literal(node) {
        if (!inside() || typeof node.value !== "string") return;
        if (!HEX.test(node.value) && !CSS_COLOR.test(node.value)) return;
        context.report({
          node,
          message: `Use a theme color token instead of the hardcoded \`${node.value}\`. A raw colour bypasses dark mode and will not shift with the theme.`,
        });
      },
    })),

    "no-hardcoded-spacing": scoped((context, inside) => ({
      Property(node) {
        if (!inside()) return;
        const k = keyName(node);
        if (k == null || !TOKENISED.has(k)) return;
        if (node.value?.type !== "Literal" || typeof node.value.value !== "number") return;
        if (node.value.value === 0) return;

        context.report({
          node: node.value,
          message: `Use a theme token for \`${k}\` rather than \`${node.value.value}\`. The scale in unistyles.ts is what keeps spacing consistent across screens and what makes a rhythm change one edit; if no token fits, add one there.`,
        });
      },
    })),

    "border-radius-needs-curve": scoped((context, inside) => ({
      ObjectExpression(node) {
        if (!inside()) return;
        const keys = new Set(node.properties.filter(p => p.type === "Property").map(keyName));
        if (keys.has("borderRadius") && !keys.has("borderCurve")) {
          context.report({
            node,
            message:
              'Add `borderCurve: "continuous"` next to borderRadius. Without it the corner is a circular arc, not the squircle every native iOS control uses.',
          });
        }
      },
    })),

    // Cross-traversal state: collect definitions and uses across the whole file,
    // then report at the end. This is what createOnce + before/after buys — under
    // the previous linter it had to live in a separate script.
    "no-unused-styles": {
      createOnce(context) {
        let defined;
        let used;
        let bail;
        return {
          before() {
            defined = new Map();
            used = new Set();
            bail = false;
            return gate(context, CREATE_MARKER);
          },
          CallExpression(node) {
            if (!isCreateCall(node)) return;
            const obj = createdObject(node);
            if (!obj) {
              bail = true;
              return;
            }
            for (const prop of obj.properties) {
              if (prop.type !== "Property" || prop.computed) {
                bail = true;
                continue;
              }
              const k = keyName(prop);
              if (k == null) bail = true;
              else defined.set(k, prop.key);
            }
          },
          MemberExpression(node) {
            if (node.object?.name !== "styles") return;
            if (node.computed) bail = true;
            else if (node.property?.type === "Identifier") used.add(node.property.name);
          },
          // A stylesheet reaching another module cannot be checked from here.
          // Only `styles` escaping matters — every component file exports something.
          ExportNamedDeclaration(node) {
            const escapes =
              node.declaration?.declarations?.some(d => d.id?.name === "styles") ||
              node.specifiers?.some(s => s.local?.name === "styles");
            if (escapes) bail = true;
          },
          ExportDefaultDeclaration(node) {
            if (node.declaration?.name === "styles") bail = true;
          },
          "Program:exit"() {
            if (bail) return;
            for (const [name, keyNode] of defined) {
              if (used.has(name)) continue;
              context.report({
                node: keyNode,
                message: `\`styles.${name}\` is never used. Delete it — an unused style is dead weight the next reader has to rule out.`,
              });
            }
          },
        };
      },
    },

    "no-style-spread": {
      createOnce(context) {
        return {
          before() {
            return gate(context, "...styles");
          },
          SpreadElement(node) {
            if (isStyleRef(node.argument)) context.report({ node, message: SPREAD_MESSAGE });
          },
          SpreadAssignment(node) {
            if (isStyleRef(node.expression ?? node.argument)) context.report({ node, message: SPREAD_MESSAGE });
          },
        };
      },
    },

    "no-conditional-style-array": {
      createOnce(context) {
        return {
          before() {
            return gate(context, STYLE_PROP_MARKER);
          },
          JSXAttribute(node) {
            if (
              node.name?.name !== "style" ||
              node.value?.type !== "JSXExpressionContainer" ||
              node.value.expression?.type !== "ArrayExpression"
            )
              return;
            for (const el of node.value.expression.elements) {
              if (el?.type === "LogicalExpression" || el?.type === "ConditionalExpression") {
                context.report({
                  node: el,
                  message:
                    "Move this into a dynamic stylesheet function — `styles.x(cond)` — instead of a conditional in a style array. A falsy entry shifts the array indices and breaks the Unistyles C++ proxy.",
                });
              }
            }
          },
        };
      },
    },
  },
});

export default plugin;
