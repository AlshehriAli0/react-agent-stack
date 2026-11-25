// what: bun silently skips a patchedDependencies entry whose version is not the installed one.
const { patchedDependencies = {} } = await Bun.file("package.json").json();

const stale = Object.keys(patchedDependencies).filter(key => {
  const at = key.lastIndexOf("@");
  const installed = require(`${process.cwd()}/node_modules/${key.slice(0, at)}/package.json`).version;
  return installed !== key.slice(at + 1);
});

if (stale.length > 0) {
  console.error(`Patched for a version that is not installed: ${stale.join(", ")}. Re-create each with \`bun patch\`.`);
  process.exit(1);
}
