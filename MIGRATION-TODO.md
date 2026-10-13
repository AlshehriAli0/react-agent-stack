# Migration status

The CLI is published as `@ashstack/create-react-agent@0.1.3`, with npm's `latest` tag
pointing to that version. Install it with `bun create @ashstack/react-agent`.

The template uses published `@ashstack/lint` and `@ashstack/fmt` packages. Reviewed
library/tooling versions are pinned; Expo supplies SDK-compatible React/RN versions.
Legend State uses the newest published v3 release, `3.0.0-beta.48`.

The repository remains `AlshehriAli0/react-agent-stack`; package metadata and documentation
point to it. Historical eval apps and results remain frozen.

## Release validation

- 54 CLI tests, type checks, formatting and documentation checks passed.
- Packed CLI dry run and a fresh scaffold's eight verification checks passed.
- GitHub CI passed both jobs, including the fresh scaffold and clean Git history checks.
- React Doctor scored 100/100. Native builds and device behavior were not tested.

## Publishing

The first scoped publication used an authenticated npm session. npm's trusted publisher
is now registered for `AlshehriAli0/react-agent-stack` and `release.yml`. Future releases
use the Release workflow's version input to bump, validate, publish and create a release.

The GitHub release `v0.1.3` includes the published tarball. Its integrity matches the
locally tested artifact. The old `create-react-agent-stack` package remains available;
deprecating it is a separate migration decision.
