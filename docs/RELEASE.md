# Releases

`.github/workflows/release.yml` releases every push to `master` (or `main`) and supports manual dispatch.

## Version

Before merging, set both manifests to the same version, newer than the target branch and the latest release tag. `bun scripts/release/next-version.ts` suggests a version using the highest `vX.Y.Z` tag as its baseline and these conventional commits:

| Commit | Bump |
| --- | --- |
| `feat:` | minor |
| `feat!:` or a `BREAKING CHANGE:` body | major; minor below `1.0.0` |
| `fix:`, `docs:`, `chore:`, other, or non-conventional | patch |

Run `bun scripts/release/set-version.ts X.Y.Z`, then `bun run build` using Bun 1.4.4. Commit both manifests and the regenerated bundles. Keep the PR up to date with `master` and require the **Check release version** check in branch protection to prevent merging conflicting bumps.

## Workflow

1. The PR check validates the version and rebuilds the four bundles to verify the committed copies.
2. After merge, CI runs typecheck, Bun tests, Playwright checks, and the same bundle verification.
3. CI tags the merged commit `vX.Y.Z` and publishes the extension ZIP and checksum. The ZIP includes the bundled OpenCode plugin.

Release notes explicitly compare against the preceding version tag when one exists. Tags through `v0.3.2` still point at release-only commits outside the default branch.

The ZIP is `openchamber-quota-vX.Y.Z.zip`; the checksum is `openchamber-quota-vX.Y.Z.zip.sha256`.

## OpenCode plugin

Each new release tag contains an installable OpenCode V2 package at `src/opencode-plugin/`. Use `git+https://github.com/cardin/openchamber-quota.git#vX.Y.Z::path:src/opencode-plugin` in `opencode.jsonc`, replacing `vX.Y.Z` with a tag that has `src/opencode-plugin/package.json`. Tags through `v0.2.7` predate the package.

To update, change the tag in the plugin entry. The GitHub tag supplies the package; the release ZIP is for installing the OpenChamber extension. See [ADR-027](ADR.md#adr-027-distribute-the-opencode-plugin-from-release-tags).

## Branch protection

`master` remains protected. The workflow writes tags and GitHub Releases only. A plain Git install reads `master`; a tagged URL or release ZIP selects a specific published version. See [ADR-028](ADR.md#adr-028-version-the-default-branch-before-release).

## Manual release

```bash
gh workflow run release.yml --ref master
```

Dispatch publishes the version already on `master`. An existing release is left unchanged; rerunning the original job can reuse a tag at that commit if its release is missing.

Do not delete published release tags; they are the version history.
