// `babel-preset-expo` adds the worklets plugin itself, but its `worklets` option is
// a boolean, so there is no way to pass `bundleMode` through it. Turning the
// preset's copy off and adding the plugin by hand is the only way to configure it,
// and adding it while leaving the preset's copy on would apply it twice.
//
// `reanimated: false` is the other half of that: with only `worklets: false` the
// preset falls through to `react-native-reanimated/plugin`, which re-exports the
// same worklets plugin with no options — a second copy running with bundle mode off.
const workletsOptions = { bundleMode: true, strictGlobal: true };

module.exports = function babelConfig(api) {
  api.cache(true);

  return {
    presets: [["babel-preset-expo", { worklets: false, reanimated: false }]],
    plugins: [
      ["react-native-unistyles/plugin", { root: "src" }],
      // Last on purpose. The worklets plugin rewrites function bodies and has to
      // see them after every other plugin is done with them.
      ["react-native-worklets/plugin", workletsOptions],
    ],
  };
};
