const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");
const { getBundleModeMetroConfig } = require("react-native-worklets/bundleMode");

const config = getDefaultConfig(__dirname);

config.watchFolders = [...config.watchFolders, path.resolve(__dirname, "node_modules/react-native-worklets/.worklets")];

const DEV_ONLY_PACKAGES = /^genie-react(\/|$)/;

config.resolver.resolveRequest = (context, moduleName, platform) =>
  !context.dev && DEV_ONLY_PACKAGES.test(moduleName)
    ? { type: "empty" }
    : context.resolveRequest(context, moduleName, platform);

module.exports = getBundleModeMetroConfig(config);
