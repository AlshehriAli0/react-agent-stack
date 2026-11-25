const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");
const { getBundleModeMetroConfig } = require("react-native-worklets/bundleMode");
const { withUnistylesConfig } = require("react-native-unistyles/metro");

const config = getDefaultConfig(__dirname);

config.watchFolders = [...config.watchFolders, path.resolve(__dirname, "node_modules/react-native-worklets/.worklets")];

config.transformer.getTransformOptions = () => Promise.resolve({ transform: { inlineRequires: true } });

const DEV_ONLY_PACKAGES = /^genie-react(\/|$)/;

config.resolver.resolveRequest = (context, moduleName, platform) =>
  !context.dev && DEV_ONLY_PACKAGES.test(moduleName)
    ? { type: "empty" }
    : context.resolveRequest(context, moduleName, platform);

module.exports = withUnistylesConfig(getBundleModeMetroConfig(config));
