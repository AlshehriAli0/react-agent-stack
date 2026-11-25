// what: Expo must disable its automatic Worklets plugins when configuring the plugin manually.
const workletsOptions = { bundleMode: true, strictGlobal: true };

module.exports = function babelConfig(api) {
  api.cache(true);

  return {
    presets: [["babel-preset-expo", { worklets: false, reanimated: false }]],
    plugins: [["react-native-worklets/plugin-oxc/babel", workletsOptions]],
  };
};
