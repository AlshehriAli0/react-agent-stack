// Merging the template's package.json overlay onto the one create-expo-app wrote.
//
// This is the only policy in the scaffold that is pure, and the only one that has
// silently produced a wrong file, so it is a module of its own with the write
// left to the caller.

export interface ExpoPackageJson {
  name: string;
  version: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

export interface Overlay {
  main: string;
  scripts: Record<string, string>;
  devDependencies?: Record<string, string>;
  [key: string]: unknown;
}

const sorted = (entries: Record<string, string> | undefined) =>
  Object.fromEntries(Object.entries(entries ?? {}).sort());

// Expo owns what it resolved: the name, the version, and the dependency versions
// that match the SDK it just pinned. The overlay owns the entry point, the
// scripts, and the tooling Expo has no opinion about. Anything else the overlay
// carries — the expo block, reanimated's feature flags, patchedDependencies —
// passes through untouched, so adding one there needs no change here.
export const mergeOverlay = (expo: ExpoPackageJson, overlay: Overlay): Record<string, unknown> => {
  const { _comment, main, scripts, devDependencies, ...rest } = overlay;

  return {
    name: expo.name,
    version: expo.version,
    private: true,
    main,
    scripts,
    dependencies: sorted(expo.dependencies),
    devDependencies: sorted({ ...expo.devDependencies, ...devDependencies }),
    ...rest,
  };
};

export const renderPackageJson = (merged: Record<string, unknown>) => `${JSON.stringify(merged, null, 2)}\n`;
