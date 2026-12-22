const fs = require("node:fs");
const path = require("node:path");
const { FileStore } = require("@expo/metro-config/file-store");
const { getDefaultConfig } = require("expo/metro-config");
const { getBundleModeMetroConfig } = require("react-native-worklets/bundleMode");
const { withUnistylesConfig } = require("react-native-unistyles/metro");

const config = getDefaultConfig(__dirname);

const workletsDir = path.resolve(__dirname, "node_modules/react-native-worklets/.worklets");
const cacheDir = path.resolve(__dirname, "node_modules/.cache/metro");

config.watchFolders = [...config.watchFolders, workletsDir];

// what: a cache hit skips writing its worklet file, so the cache is per project and goes when those files do.
if (!fs.existsSync(workletsDir)) fs.rmSync(cacheDir, { recursive: true, force: true });
config.cacheStores = [new FileStore({ root: cacheDir })];

config.transformer.getTransformOptions = () =>
  Promise.resolve({ transform: { experimentalImportSupport: true, inlineRequires: true } });

const DEV_ONLY_PACKAGES = /^genie-react(\/|$)/;

config.resolver.resolveRequest = (context, moduleName, platform) =>
  !context.dev && DEV_ONLY_PACKAGES.test(moduleName)
    ? { type: "empty" }
    : context.resolveRequest(context, moduleName, platform);

module.exports = withUnistylesConfig(getBundleModeMetroConfig(config));
