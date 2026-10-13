# Migration status

The working tree renames the CLI to `@ashstack/create-react-agent` and uses the published
`@ashstack/lint` and `@ashstack/fmt` packages. Native/library/tooling versions are reviewed
and pinned in the scaffold and overlay; Expo supplies SDK-compatible React/RN versions.
Legend State uses the newest published v3 release, `3.0.0-beta.48`.

The old first-publication instructions and lint diagnostic counts were stale. Validate the
current tree with CLI checks, a packed CLI dry run, and a fresh scaffold's `bun verify`.
Historical eval apps and results remain frozen; new fixtures use the current scaffold.

## External delivery

These actions are separate from the local update:

- Package metadata uses the existing GitHub repository, `AlshehriAli0/react-agent-stack`.
- Before publishing the renamed CLI, confirm its npm package exists and register the correct
  repository and `release.yml` as its trusted publisher. Existing registrations do not
  automatically follow a package rename.
- After a release, verify `bun create @ashstack/react-agent` against the published package.
- Deprecate `create-react-agent-stack` when the replacement is available.

Release publication and trusted-publisher setup are tracked during delivery.
