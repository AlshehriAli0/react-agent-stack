// Enforces project file-placement conventions.
// Scoped via overrides in .oxlintrc.json — the glob does the file matching, so a
// rule that only cares where a file is just flags anything it runs on.

import { readdirSync } from "node:fs";
import { join } from "node:path";

import { eslintCompatPlugin } from "@oxlint/plugins";

const gate = (context, ...markers) => {
  const text = context.sourceCode?.getText?.();
  return text == null || markers.some(m => text.includes(m));
};

const UI_DIR = "src/components/ui";
const PLATFORM_SUFFIX = /\.(ios|android|native|web)$/;

// The design system is whatever is in components/ui, read once at startup rather
// than listed in config. A list would need editing every time a primitive is
// added, and the failure mode of forgetting is a rule that quietly protects less
// than it appears to.
const toPascalCase = name =>
  name
    .split("-")
    .filter(Boolean)
    .map(part => part[0].toUpperCase() + part.slice(1))
    .join("");

// A primitive named X also covers the older React Native ways of doing X.
const ALSO_COVERS = {
  Pressable: ["TouchableOpacity", "TouchableHighlight", "TouchableWithoutFeedback", "TouchableNativeFeedback"],
};

const readDesignSystem = () => {
  const banned = new Map();

  let files;
  try {
    files = readdirSync(join(process.cwd(), UI_DIR));
  } catch {
    // No design system yet. The rule has nothing to enforce and stays silent.
    return banned;
  }

  for (const file of files) {
    if (!file.endsWith(".tsx")) continue;

    const base = file.slice(0, -4).replace(PLATFORM_SUFFIX, "");
    if (base === "index") continue;

    const name = toPascalCase(base);
    const from = `@/components/ui/${base}`;

    banned.set(name, { name, from });
    for (const alias of ALSO_COVERS[name] ?? []) banned.set(alias, { name, from });
  }

  return banned;
};

const banned = readDesignSystem();

// The one sanctioned comment, and it is meant to stay rare. `why:` is greppable
// precisely so that a reviewer can count them.
const SANCTIONED = /^why:/i;

const COMMENT_MESSAGE = [
  "A comment here means the code is not clear enough yet. Rename the value, pull the block into a named function,",
  "or give it a type that carries the meaning, until the comment would only repeat the code — then delete it.",
  "Explaining unclear code is not a fix; rewriting it is.",
  "",
  "`why:` is not a general escape hatch and is not a way to keep a comment you are attached to. It is for a reason",
  "that cannot be expressed in code at all: a library footgun, an ordering constraint, a workaround with a link.",
  "The test is whether removing the comment would cause a silent failure — something that still compiles, still",
  "passes lint, and is wrong at runtime. If a reader would merely have been mildly curious, delete it instead.",
].join("\n");

const plugin = eslintCompatPlugin({
  meta: { name: "structure" },
  rules: {
    "components-tsx-only": {
      createOnce(context) {
        return {
          Program(node) {
            context.report({
              node,
              message:
                "components/ holds components and a barrel, nothing else. Move this to src/utils (helpers, pure logic), src/hooks (a hook), or src/api/<feature>/ (data access).",
            });
          },
        };
      },
    },

    // A module the bundler can only discover at runtime is a module Metro
    // inlines anyway, so the laziness is imagined while the cost is real: the
    // export is untyped, nothing checks the path, and a rename leaves a string
    // that still compiles.
    // `require` is already covered by typescript/no-require-imports. Nothing
    // built in catches the `import()` form, so only that half is written here.
    "no-dynamic-import": {
      createOnce(context) {
        return {
          before() {
            return gate(context, "import(");
          },
          ImportExpression(node) {
            context.report({
              node,
              message:
                "Import this at the top of the file. A dynamic `import()` buys no laziness here — Metro inlines it into the same bundle — so all it costs is a module the typechecker cannot follow and a path nothing resolves on a rename. To keep something out of a release build, branch on `__DEV__` inside a component that returns null.",
            });
          },
        };
      },
    },

    // No before() gate here: the gate would have to materialise the source text,
    // which costs as much as the one getAllComments call it would be avoiding.
    "no-comments": {
      createOnce(context) {
        return {
          Program() {
            const comments = context.sourceCode?.getAllComments?.() ?? [];
            if (comments.length === 0) return;

            // Only read here. A file with no comments — the normal case once this
            // rule has been applied — never pays for it.
            const text = context.sourceCode.getText();

            let previousEnd = -1;
            let previousAllowed = false;

            for (const comment of comments) {
              if (comment.type === "Shebang") continue;

              let allowed = SANCTIONED.test(comment.value.trim());

              // A `why:` block runs over several lines, and each line is its own
              // comment node. A run directly under an allowed one continues it; a
              // blank line ends the run, so one `why:` cannot license a whole file.
              if (!allowed && previousAllowed) {
                const between = text.slice(previousEnd, comment.start);
                allowed = between.trim() === "" && (between.match(/\n/g) ?? []).length === 1;
              }

              if (!allowed) context.report({ node: comment, message: COMMENT_MESSAGE });

              previousEnd = comment.end;
              previousAllowed = allowed;
            }
          },
        };
      },
    },

    // Deliberately no before() gate. A gate has to scan the whole source string,
    // and this rule only ever looks at import declarations — a handful per file,
    // each a single Map lookup. The gate would cost more than the work it skips.
    "use-design-system": {
      createOnce(context) {
        return {
          ImportDeclaration(node) {
            if (banned.size === 0) return;
            if (node.source?.value !== "react-native") return;

            for (const specifier of node.specifiers ?? []) {
              if (specifier.type !== "ImportSpecifier") continue;

              // Matched on the imported name, not the local one, so
              // `import { Text as RNText }` is caught rather than renamed past.
              const imported = specifier.imported?.name;
              const replacement = imported == null ? undefined : banned.get(imported);
              if (replacement === undefined) continue;

              context.report({
                node: specifier,
                message: `This project has its own ${replacement.name}. Import it from "${replacement.from}" instead of taking ${imported} from react-native. The wrapper is where the theme colours, the typography tokens and the font-scaling cap live, so the raw one renders unthemed and drifts from every screen around it.`,
              });
            }
          },
        };
      },
    },
  },
});

export default plugin;
