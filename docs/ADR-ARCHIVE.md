# Superseded Architecture Decisions

Kept verbatim for history. These are not current decisions; see [ADR.md](ADR.md).

## ADR-003: Support one fixed custom provider format

**Status:** Superseded by [ADR-025](ADR.md#adr-025-retire-custom-provider-support); scope was previously superseded by [ADR-021](ADR.md#adr-021-scope-quota-requirements-to-opencode-providers).

**Decision:** A custom provider is a label, HTTPS endpoint, and key returning the versioned `openchamber-quota-v1` document. The plugin validates windows, caps, and balances and offers no format picker, mappings, scripts, or custom headers.

**Alternatives rejected:** User-defined field mappings (unbounded validation and support burden); per-provider code in the settings page (not portable or testable).

## ADR-006: Keep selection and display preferences instance-scoped

**Status:** Superseded by [ADR-011](ADR.md#adr-011-share-quota-settings-per-openchamber-server); its surviving selection defaults moved there.

**Context:** Users need stable choices across sessions and restarts, but instances must not share selections. Providers and window types appear over time.

**Decision:** Store `quota.display.v1` in `host.storage`. First use shows every configured provider and its windows; an explicitly saved empty selection stays empty. A newly added provider is enabled with its current windows; a newly reported window type stays opt-in. Remaining is the default display mode; Used is a persisted presentation choice. Non-reporting balances are shown unless the user hides them per provider.

**Alternatives rejected:** Host-owned preferences (not exposed to guests); per-session preferences (lose choices); auto-enabling every new window type (unexpected rows).

## ADR-007: Hide custom-provider setup until it can be verified

**Status:** Superseded by [ADR-021](ADR.md#adr-021-scope-quota-requirements-to-opencode-providers) and retired by [ADR-025](ADR.md#adr-025-retire-custom-provider-support).

**Context:** No live custom endpoint is available to validate the setup flow end to end. Offering an unverified connection path would invite failures that look like plugin bugs.

**Decision:** Remove Custom from the add-provider list. Keep the adapter, schema, and existing connections so the path can be restored once a live endpoint is available. Custom-provider setup is deferred, not retired.

**Alternatives rejected:** Leaving the option visible with a warning (still untestable); deleting the adapter (loses completed work and existing connections).

## ADR-008: Defer Codex and Zen setup; investigate OAuth logins

**Status:** Superseded for setup by [ADR-010](ADR.md#adr-010-use-an-opencode-plugin-as-the-sole-credential-path) and [ADR-014](ADR.md#adr-014-source-openai-and-zen-from-opencode-credentials). The adapters and live-verification caution stand.

**Context:** No live Codex or Zen accounts are available for verification. The reference quota implementation reads OpenCode OAuth logins (with Console org metadata for Zen) and refreshes tokens; our extension currently imports a Codex CLI login and uses a key-based Zen path.

**Decision:** Hide Codex and Zen from the add-provider list while no verified login exists. Keep their adapters and existing connections. Future work is to evaluate OAuth login support and Console token refresh, then re-enable setup only after live verification.

**Alternatives rejected:** Shipping unverified key flows (users get avoidable failures); deleting the adapters (loses provider work and leaves REQ 2 coverage permanently reduced).

## ADR-009: Reuse OpenCode-held credentials through the quota-provider role

**Status:** Superseded by [ADR-010](ADR.md#adr-010-use-an-opencode-plugin-as-the-sole-credential-path) for credential sourcing. The service architecture and secret-free snapshot stand.

**Context:** Users enter provider keys into Quota settings, so the service keeps a second copy of credentials OpenCode already holds. That blocks OAuth logins, forces re-entry, and duplicates secret storage. ADR-002 rejected reading either credential store directly.

**Decision:** Reuse OpenCode-held credentials only through OpenChamber's approved usage-provider contract, which supplies credentials for the providers the extension declares after the user approves that exact list. Providers OpenCode holds no credential for keep keys entered in Quota settings. No component reads the OpenChamber or OpenCode credential store directly, and no credential reaches the panel. Handed credentials are per-read: never logged, persisted, or returned. An expired OAuth credential is reported as an auth error; refreshing it inside the service remains out of scope.

**Alternatives rejected:** An OpenCode plugin that fetches and publishes quota (runs with the user's full OpenCode access, and guest access blocks the return path); direct store reads (ADR-002; unsupported internals); manual keys only (no OAuth, duplicate secrets).

**Consequences:** Approval names the providers and is asked again when that list changes. Existing stored keys for those providers become redundant; this pre-release upgrade does not migrate them (ADR-010). Historical: ADR-010 replaced this design before implementation.

## ADR-026: Release every merge with a release-only tag commit

**Status:** Superseded by [ADR-028](ADR.md#adr-028-version-the-default-branch-before-release).

**Context:** Every merge to the default branch should produce a GitHub release and increment the semantic version. The default branch `master` is protected with admin enforcement, so a workflow cannot commit a version bump back to it. The repository had no release automation or tags.

**Decision:** Run `.github/workflows/release.yml` on pushes to `master`/`main`. Derive the next version from conventional commits since the highest `vX.Y.Z` tag: patch by default, minor for `feat`, major for breaking changes (minor below `1.0.0`). Verify with typecheck, Bun tests, Playwright checks and the build. Create a release-only commit with the bumped `package.json` and rebuilt bundles, tag it, and publish a GitHub release with generated notes and a ZIP/SHA-256 asset. Do not push the release commit to the protected branch; the tag is the release source of truth. Manual dispatch may force a bump.

**Alternatives rejected:** Release-PR automation (does not release every merge); committing the bump to `master` (blocked by branch protection); a PAT or GitHub App bypass (adds a hidden credential and weakens branch protection); tagging the merge commit without a versioned tree (the release source would keep the old package version).

**Consequences:** `master`'s `package.json` is not updated by releases; release tags carry the bumped version. Every merge produces a tag and release. Reruns skip an existing release. Release tags are not ancestors of `master`, so use `git tag --list 'v*' --sort=-v:refname` rather than `git describe` to find the latest version.
