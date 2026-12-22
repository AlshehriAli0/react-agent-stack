// what: bun installs anyway when a patch targets another version, and only `expo export` notices a mixed Metro.
const manifest = (name: string) => require(`${process.cwd()}/node_modules/${name}/package.json`);
const { patchedDependencies = {} } = await Bun.file("package.json").json();
const problems: string[] = [];

const stale = Object.keys(patchedDependencies).filter(key => {
  const at = key.lastIndexOf("@");
  return manifest(key.slice(0, at)).version !== key.slice(at + 1);
});
if (stale.length > 0) {
  problems.push(`Patched for a version that is not installed: ${stale.join(", ")}. Re-create each with \`bun patch\`.`);
}

const pinned = manifest("@expo/metro").dependencies;
for (const name of ["metro", "metro-runtime"]) {
  const { version } = manifest(name);
  if (version === pinned[name]) continue;
  problems.push(
    `${name} ${version} is installed but @expo/metro pins ${pinned[name]}. ` +
      "Move `overrides`, `patchedDependencies` and the files in patches/ to that version together."
  );
}

if (problems.length > 0) {
  console.error(problems.join("\n"));
  process.exit(1);
}
