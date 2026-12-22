# An update only reaches a build with the same fingerprint

`runtimeVersion` is a hash of everything native about this project. An update published at one fingerprint
is invisible to a build made at another — no error, no warning, `eas update` exits 0 and every user keeps
the old app forever. That single fact decides everything below.

## Contents

- [The three profiles](#the-three-profiles)
- [What can ship as an update](#what-can-ship-as-an-update)
- [Publishing an update](#publishing-an-update)
- [Fingerprint hygiene](#fingerprint-hygiene)
- [Versions](#versions)
- [Rolling back](#rolling-back)
- [Native directories](#native-directories)
- [What only a human can do](#what-only-a-human-can-do)
- [Upgrading the SDK](#upgrading-the-sdk)
- [Going deeper](#going-deeper)

## The three profiles

`eas.json` defines `development`, `preview` and `production`, each on its own channel, each with an
`APP_VARIANT` that `app.config.ts` turns into a distinct name. The variants share one bundle id, so installing
one on a device replaces another.

- `development` — a dev client, internal distribution. What you install once and then reload JS into. Its
  channel is declared but ignored: a development build can load an update from any channel.
- `preview` — a real release build, internal distribution. What a tester gets.
- `production` — store build, `autoIncrement` on.

A build with no channel is linked to no branch, so it can never receive an update. Every profile that is
meant to get one has a channel, and a new profile needs one too.

`appVersionSource: "remote"` means EAS owns the build number. Do not hand-edit one.

## What can ship as an update

Only what the JavaScript bundle contains: TypeScript, styles, copy, and assets the bundler already reaches.

Everything else needs a new binary — and the list is longer than it looks. Adding or removing any dependency
that autolinks. Any change to a config plugin or its arguments. Any change to `permissions`, `entitlements`,
`infoPlist`, `scheme`, `bundleIdentifier`, `package`, or an icon or splash asset path. Any file added or
edited in `patches/`. Any change to `package.json` scripts. Any SDK bump.

Two of those surprise people. A patch is a native change, so patching a dependency can never be the fast
way to ship a fix. And renaming a script in `package.json` moves the fingerprint, which is enough on its own
to orphan every build in the field.

## Publishing an update

```
eas fingerprint:compare --build-id <the build you expect this to reach>
eas update --channel production --environment production
```

The compare is not optional and nothing else does it. `eas update` has no compatibility flag and no
warning, and `--auto` checks nothing either; the only way to find out you published into the void is to
compare, or to notice weeks later that nobody has the fix. If the fingerprints differ, the answer is a
build, not an update.

`--environment` is required. Without it the command fails with an error that reads like a configuration
problem rather than a missing flag.

## Fingerprint hygiene

The policy is `runtimeVersion: { policy: "fingerprint" }` in `app.config.ts` and it stays that way. The
alternatives both fail worse: `appVersion` does not move when native code changes, so the server serves new
JS to a binary that lacks the native module it calls and the app crashes on users' phones; `nativeVersion`
is incompatible with the remote version source this project uses.

`.fingerprintignore` is what keeps the fingerprint from moving for reasons that are not native changes.
Editing `agent-docs/` is the big one — without the markdown rule, every doc edit would rotate the runtime version
and force a rebuild on both platforms.

It also excludes derived build output — `**/nitrogen/generated/**`, `**/ios/generated/**`,
`**/*.xcodeproj/**`, `**/*.xcframework/**`. EAS hashes once on Linux before `pod install` and once on macOS
after it, and those directories differ between the two, which produces a runtime version mismatch on an
otherwise clean build. This stack ships several Nitro modules, so the nitrogen rule is the one that bites.

`.easignore` and `.fingerprintignore` decide different things — what gets uploaded, and what gets hashed —
and they have to stay consistent about anything the fingerprint actually reads. A native input kept out of
the upload but left in the hash makes the local fingerprint and the build's fingerprint describe different
trees, and every comparison after that is a lie.

When adding something that generates files into `node_modules` or into a native directory, check whether it
needs a line in both.

## Versions

The marketing version is `version` in `app.json`, and that is the one place to bump it. `app.config.ts` does
not set it — it passes app.json's through — and `package.json`'s version belongs to npm, not to the app.

`checkAutomatically: "ON_LOAD"` with `fallbackToCacheTimeout: 0` means the app checks for an update on every
launch and never blocks startup waiting for one. The update lands on the _next_ launch. That is deliberate:
blocking on the network at cold start is a worse regression than a one-launch delay.

## Rolling back

`eas update:rollback` returns to the previous update on that branch and runtime version.
`eas update:roll-back-to-embedded` returns to the JS that shipped inside the binary, which is the one that
always works.

`--rollout-percentage` on `eas update` ships to a fraction of users first. Worth it for anything touching a
flow you cannot easily test.

## Native directories

`ios/` and `android/` are generated, never committed and never uploaded, so a cloud build runs its own
prebuild. Locally, `expo run` reuses the directories that exist, so a change to `app.config.ts` does nothing
there until the next prebuild.

So `prebuild` is only ever run deliberately — `bun prebuild:ios`, then `bun ios` — and never from a script or
a check.

## What only a human can do

None of this can be automated, and the useful thing an agent can do is name which one is blocking and stop:

- Enrolling in the Apple Developer Program and the Google Play Developer program.
- Signing in to Apple with 2FA the first time credentials are generated.
- Creating the App Store Connect API key, and the Google Play service-account key.
- Registering the bundle id, answering the App Privacy and data-safety questions, uploading screenshots,
  completing the store listing.
- Running `eas build` interactively once per platform, so it can prompt for what it needs. Everything after
  that can be `--non-interactive`.
- Pressing Submit for review.

Registering a new iOS test device is a half-human case: the device is added in seconds, but Apple can take a
day or more to process it, and the first build after adding one may fail for that reason alone.

## Upgrading the SDK

An SDK bump is a native change, a new binary, and a new fingerprint, so it is never urgent and never quick.

Run `npx expo install --fix` after the bump so every Expo-managed package moves to the version that SDK
expects, then `npx expo-doctor`, then a real build on both platforms before touching anything else. Every
patch in `patches/` is pinned to an exact version and has to be re-derived or dropped; check whether the fix
has shipped upstream first, because usually it has.

`npx expo-doctor` is the dependency and store-compatibility check, and it needs the network, which is why it
is not part of `bun verify`. `bun doctor` is a different tool that lints React code.

## Going deeper

- EAS Update, and what it can and cannot carry — <https://docs.expo.dev/eas-update/introduction/>
- Runtime versions — <https://docs.expo.dev/eas-update/runtime-versions/>
- `@expo/fingerprint` — <https://docs.expo.dev/versions/latest/sdk/fingerprint/>
- `eas.json` reference — <https://docs.expo.dev/eas/json/>
- Managed credentials — <https://docs.expo.dev/app-signing/managed-credentials/>
- Continuous native generation — <https://docs.expo.dev/workflow/continuous-native-generation/>
- SDK upgrade guide — <https://docs.expo.dev/workflow/upgrading-expo-sdk-walkthrough/>
