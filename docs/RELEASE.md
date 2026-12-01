# Releases

`.github/workflows/release.yml` releases every push to `master` (or `main`) and supports manual dispatch.

## Version

The baseline is the highest `vX.Y.Z` tag. Without tags, it is the `package.json` version (`0.2.4` at the time of writing).

Commits since the last tag choose the bump:

| Commit | Bump |
| --- | --- |
| `feat:` | minor |
| `feat!:` or a `BREAKING CHANGE:` body | major; minor below `1.0.0` |
| `fix:`, `docs:`, `chore:`, other, or non-conventional | patch |

Every merge receives a release. A manual run may force `patch`, `minor`, or `major`; a forced major may cross `1.0.0`.

## Workflow

1. Typecheck, Bun tests, Playwright checks, and the build run.
2. Both package manifests get the new version and the four bundles are rebuilt.
3. The OpenCode package is packed, installed offline, and imported in a clean directory.
4. A release-only commit is created and tagged `vX.Y.Z`.
5. The tag is pushed and a GitHub release is published with generated notes, an extension ZIP, and a SHA-256 file.

Release notes explicitly compare against the preceding version tag when one exists. Release-only commits are outside the branch history, so GitHub's automatic baseline can include changes from earlier releases.

The ZIP is `openchamber-quota-vX.Y.Z.zip`; the checksum is `openchamber-quota-vX.Y.Z.zip.sha256`.

## OpenCode plugin

Each new release tag contains an installable OpenCode V2 package at `src/opencode-plugin/`. Use `git+https://github.com/cardin/openchamber-quota.git#vX.Y.Z::path:src/opencode-plugin` in `opencode.jsonc`, replacing `vX.Y.Z` with a tag that has `src/opencode-plugin/package.json`. Tags through `v0.2.7` predate the package.

To update, change the tag in the plugin entry. The GitHub tag supplies the package; the release ZIP is for installing the OpenChamber extension. See [ADR-027](ADR.md#adr-027-distribute-the-opencode-plugin-from-release-tags).

## Branch protection

`master` is protected, so the release commit is not pushed back to it. The tag is the release source of truth; `master` keeps the last committed manifest versions. The release tag's parent is the merged commit.

Every release tag points to a release-only commit, not to a commit on `master`. To find the latest version, use `git tag --list 'v*' --sort=-v:refname`, not `git describe` from `master`.

## Manual release

```bash
gh workflow run release.yml -f bump=patch
```

Rerunning a release is safe: an existing release is left unchanged, and a tag without its release is repaired.

Do not delete published release tags; they are the version history.
