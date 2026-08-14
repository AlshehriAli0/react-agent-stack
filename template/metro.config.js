// Bundle mode moves worklet compilation into the bundler, which is what makes
// worklets debuggable and lets them live in normal modules. It needs this metro
// wrapper as well as the babel option; setting only one of the two fails at
// runtime rather than at build time.
const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");
const { getBundleModeMetroConfig } = require("react-native-worklets/bundleMode");

const config = getDefaultConfig(__dirname);

// Bundle mode writes compiled worklets into this directory, and metro will not
// hash a file it is not watching. Without it the bundler fails with "Failed to
// get the SHA-1", which reads like a corrupt cache and is not one. The metro
// patch upstream requires covers the same failure; watching the directory is
// the belt to its braces, and one line is cheaper than finding out which of the
// two a metro upgrade broke.
config.watchFolders = [...config.watchFolders, path.resolve(__dirname, "node_modules/react-native-worklets/.worklets")];

// A `__DEV__` guard runs at runtime, so metro still follows the import above it
// and ships the whole package in the release bundle. Cutting a dev-only package
// at resolution is what actually keeps it out. `getBundleModeMetroConfig` calls
// this one as its fallback, so it has to be assigned before the wrapper.
const DEV_ONLY_PACKAGES = /^genie-react(\/|$)/;

config.resolver.resolveRequest = (context, moduleName, platform) =>
  !context.dev && DEV_ONLY_PACKAGES.test(moduleName)
    ? { type: "empty" }
    : context.resolveRequest(context, moduleName, platform);

module.exports = getBundleModeMetroConfig(config);
