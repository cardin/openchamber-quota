# Architecture Decisions

## ADR-001: Use a Work Status section and a Pages settings page

**Status:** Accepted (2026-11-23)

**Context:** OpenChamber exposes extension status sections and full-screen pages. The quota UI must appear beside the chat, not in the right rail, and configuration needs a durable home.

**Decision:** Contribute a `statusSection` titled **Quotas** for display and a `page` titled **Quota settings** under the sidebar's **Pages** entry. The status section stays display-only.

**Alternatives rejected:** A rail tab (wrong surface); extending the built-in Usage card (host-owned); a native host panel (requires changing OpenChamber).

## ADR-002: Own provider I/O in a local guest service

**Status:** Accepted (2026-11-23); the credential-source clause is superseded in part by [ADR-010](#adr-010-use-an-opencode-plugin-as-the-sole-credential-path). The local service and secret-free snapshot stand.

**Context:** The stock guest cannot read OpenChamber's quota data or credential store, and the host will not be changed. The extension still needs provider credentials, rate limiting, caching, and normalized data.

**Decision:** Ship a host-runtime service on loopback, authenticated with the host-injected token. The section calls it through `host.serviceRequest`. Credentials stay in the service data directory; the service returns a secret-free snapshot.

**Alternatives rejected:** A host bridge (requires host changes); reading OpenCode or OpenChamber credentials (unsupported and out of bounds); depending on an external quota plugin (limited coverage); vendor CLIs for every provider (heavy, uneven output).

## ADR-003: Support one fixed custom provider format

**Status:** Superseded by [ADR-025](#adr-025-retire-custom-provider-support); scope was previously superseded by [ADR-021](#adr-021-scope-quota-requirements-to-opencode-providers).

**Decision:** A custom provider is a label, HTTPS endpoint, and key returning the versioned `openchamber-quota-v1` document. The plugin validates windows, caps, and balances and offers no format picker, mappings, scripts, or custom headers.

**Alternatives rejected:** User-defined field mappings (unbounded validation and support burden); per-provider code in the settings page (not portable or testable).

## ADR-004: Use the system trust store only

**Status:** Accepted (2026-11-24)

**Context:** The service runs in a restricted guest environment where runtime CA overrides are not dependable. A user-facing CA path was implemented, then removed by product decision.

**Decision:** Provider requests are HTTPS-only, reject redirects, and use the runtime trust store. No custom CA bundle or certificate setting is offered.

**Alternatives rejected:** A configurable PEM path (extra secret-handling and no reliable guest-environment behavior); disabling verification (unsafe).

## ADR-005: Normalize provider-specific quota shapes

**Status:** Accepted (2026-11-23); the Codex CLI-login clause is superseded by [ADR-014](#adr-014-source-openai-and-zen-from-opencode-credentials). The Zen budget endpoint was retired upstream on 2026-11-30; the usage response shape is maintained separately.

**Decision:** Provider adapters convert each API into the common snapshot:

- **Tavily:** plan, key, and PAYG limits become monthly windows reset at 00:00 UTC on the first; PAYG usage without a limit becomes a balance; key usage without a limit is hidden.
- **OpenRouter:** a limited key becomes a window; an unlimited key becomes a spend balance.
- **OpenCode Go:** prefer precise Console used/limit meters; fall back to whole-percent usage from the Go API. This matches the built-in Usage percentages.
- **OpenAI:** use the plugin-supplied OpenCode OAuth token and account id; no OAuth flow or OpenAI API-key quota path in the extension.
- **OpenCode Zen:** use Console usage and budget endpoints; an unaccepted credential is an auth error rather than invented data.

**Consequences:** Tavily and OpenCode Go have provider-specific reset and precision rules. ADR-014 replaces the earlier Codex CLI import and Zen stored-key path. The current Zen Console usage/budget path was verified live on 2026-11-28.

## ADR-006: Keep selection and display preferences instance-scoped

**Status:** Accepted (2026-11-23); storage scope is superseded by [ADR-011](#adr-011-share-quota-settings-per-openchamber-server). Explicit choices and opt-in newly discovered window types still stand; first-success initialization is clarified by ADR-011.

**Context:** Users need stable choices across sessions and restarts, but instances must not share selections. Providers and window types appear over time.

**Decision:** Store `quota.display.v1` in `host.storage`. First use shows every configured provider and its windows; an explicitly saved empty selection stays empty. A newly added provider is enabled with its current windows; a newly reported window type stays opt-in. Remaining is the default display mode; Used is a persisted presentation choice. Non-reporting balances are shown unless the user hides them per provider.

**Alternatives rejected:** Host-owned preferences (not exposed to guests); per-session preferences (lose choices); auto-enabling every new window type (unexpected rows).

## ADR-007: Hide custom-provider setup until it can be verified

**Status:** Superseded by [ADR-021](#adr-021-scope-quota-requirements-to-opencode-providers) and retired by [ADR-025](#adr-025-retire-custom-provider-support).

**Context:** No live custom endpoint is available to validate the setup flow end to end. Offering an unverified connection path would invite failures that look like plugin bugs.

**Decision:** Remove Custom from the add-provider list. Keep the adapter, schema, and existing connections so the path can be restored once a live endpoint is available. Custom-provider setup is deferred, not retired.

**Alternatives rejected:** Leaving the option visible with a warning (still untestable); deleting the adapter (loses completed work and existing connections).

## ADR-008: Defer Codex and Zen setup; investigate OAuth logins

**Status:** Superseded for setup by [ADR-010](#adr-010-use-an-opencode-plugin-as-the-sole-credential-path) and [ADR-014](#adr-014-source-openai-and-zen-from-opencode-credentials). The adapters and live-verification caution stand.

**Context:** No live Codex or Zen accounts are available for verification. The reference quota implementation reads OpenCode OAuth logins (with Console org metadata for Zen) and refreshes tokens; our extension currently imports a Codex CLI login and uses a key-based Zen path.

**Decision:** Hide Codex and Zen from the add-provider list while no verified login exists. Keep their adapters and existing connections. Future work is to evaluate OAuth login support and Console token refresh, then re-enable setup only after live verification.

**Alternatives rejected:** Shipping unverified key flows (users get avoidable failures); deleting the adapters (loses provider work and leaves REQ 2 coverage permanently reduced).

## ADR-009: Reuse OpenCode-held credentials through the quota-provider role

**Status:** Superseded by [ADR-010](#adr-010-use-an-opencode-plugin-as-the-sole-credential-path) for credential sourcing. The service architecture and secret-free snapshot stand.

**Context:** Users enter provider keys into Quota settings, so the service keeps a second copy of credentials OpenCode already holds. That blocks OAuth logins, forces re-entry, and duplicates secret storage. ADR-002 rejected reading either credential store directly.

**Decision:** Reuse OpenCode-held credentials only through OpenChamber's approved usage-provider contract, which supplies credentials for the providers the extension declares after the user approves that exact list. Providers OpenCode holds no credential for keep keys entered in Quota settings. No component reads the OpenChamber or OpenCode credential store directly, and no credential reaches the panel. Handed credentials are per-read: never logged, persisted, or returned. An expired OAuth credential is reported as an auth error; refreshing it inside the service remains out of scope.

**Alternatives rejected:** An OpenCode plugin that fetches and publishes quota (runs with the user's full OpenCode access, and guest access blocks the return path); direct store reads (ADR-002; unsupported internals); manual keys only (no OAuth, duplicate secrets).

**Consequences:** Approval names the providers and is asked again when that list changes. Existing stored keys for those providers become redundant; this pre-release upgrade does not migrate them (ADR-010). Historical: ADR-010 replaced this design before implementation.

## ADR-010: Use an OpenCode plugin as the sole credential path

**Status:** Accepted (2026-11-25); provider scope extended by [ADR-015](#adr-015-source-tavily-and-exa-through-opencode), and custom-key storage retired by [ADR-025](#adr-025-retire-custom-provider-support).

**Context:** ADR-009's quota-provider role only hands credentials while one of OpenChamber's own usage readouts is visible. The extension's Quotas section must stay current when the built-in Usage area is hidden, and it must not keep a second copy of the four providers' credentials. The Quotas section is also the extension's own UI, so it can show each signed-in provider without adding a duplicate row to OpenChamber's Usage area.

**Decision:** Do not declare OpenChamber's quota-provider role. Ship an OpenCode plugin as part of the extension. The plugin uses only OpenRouter, OpenCode Go, Zen and Codex credentials inside OpenCode, fetches quota there and sends readings only to the service. The service never receives these four credentials; current Tavily/custom keys stay service-owned. Quotas is the only extension display, independent of Usage visibility. Package approval includes service and full-access plugin permissions together.

**Alternatives rejected:** The quota-provider role with the four providers (requires the Usage area visible, adds a duplicate row, hands credentials to the service); a stored-key fallback (duplicates the secret this work removes); service-side store reads (ADR-002/009); manual refresh only (does not keep the four current while Usage is hidden).

**Consequences:** Full-access plugin execution is trusted to obey the declared-provider limit; it is not host-enforced. After approval, plugin failure leaves historical quota with a notice; package rejection or withdrawal blocks service operation. Code/folder-only updates do not promise reapproval; new permissions do. Remote bridging remains unsupported. ADR-011/012/013 define settings, refresh budgets and pre-release persistence; ADR-015 extends the provider scope to six. This supersedes ADR-009 for credential sourcing; the local service and secret-free snapshot stand. Automated checks and managed live delivery pass; Exa credit verification was skipped by the owner.


## ADR-011: Share Quota settings per OpenChamber server

**Status:** Accepted (2026-11-25); supersedes ADR-006's instance-specific storage scope. The connection-store clause is retired by [ADR-025](#adr-025-retire-custom-provider-support).

**Context:** The developer wants all clients of one OpenChamber server to use the same Quota settings, not independent selections.

**Decision:** Keep one authoritative server-owned settings document and connection store. Clients apply field changes through the service with revision/conflict handling. Preserve explicit choices, and distinguish provider encounter from first successful window initialization. Separate servers remain distinct; their plugin discovery must not overwrite or ambiguously select another server.

**Alternatives rejected:** Browser instance storage (competing settings); one global descriptor per user (cross-server collisions); defaulting windows on first unavailable entry (permanently empty selections); overriding an explicit hide when data arrives.


## ADR-012: Refresh all providers through bounded, cache-aware cycles

**Status:** Accepted (2026-11-25); the automatic legacy-wipe clause is superseded by [ADR-013](#adr-013-no-pre-release-migration-obligation-or-automatic-wipe), and the provider count is extended to six by [ADR-015](#adr-015-source-tavily-and-exa-through-opencode). Refresh and historical-display decisions stand. The original decision below is retained as history, not the current wiping contract.

**Context:** The developer wants one refresh covering all providers, approximately one-second request discovery and ten-second fetch completion. This pre-release upgrade may break the only existing user, the developer.

**Decision:** All triggers share each provider's internal scheduler; rate/retry limits decide fetch, cache or joining running work. Every bridge cycle returns all declared entries and acknowledges even cached/error results. Separate discovery, total operation and publication budgets. Historical samples remain visible with age after expiry, without live estimates. Wipe old extension state once instead of migration; never wipe OpenCode logins, and preserve newly configured keys/settings thereafter.

**Alternatives rejected:** Provider-targeted refresh (not desired); manual rate-limit bypass and parallel timer/request loops (duplicate calls); per-endpoint renewed timeouts (unbounded completion); endless refreshing for expired cached windows (misleading); legacy credential migration/backups (rejected).


## ADR-013: No pre-release migration obligation or automatic wipe

**Status:** Accepted (2026-11-25); supersedes ADR-012's automatic legacy-wipe clause.

**Context:** The developer clarified that no one else uses the extension yet. The earlier legacy comment removed the need for backward compatibility; it did not request automatic data-clearing behavior.

**Decision:** Do not build legacy migration or an automatic upgrade-reset mechanism. Preserve supported connections, settings and cache during normal operation. Incompatible development data may be manually cleared in a separate developer action, never automatically as part of this feature. OpenCode logins remain untouched.

**Alternatives rejected:** A storage-epoch wipe on startup/upgrade (unrequested destructive behavior); migration of old development formats (no users require it).


## ADR-014: Source OpenAI and Zen from OpenCode credentials

**Status:** Accepted (2026-11-25); supersedes ADR-005's Codex CLI-login clause and ADR-008's deferral of OpenAI/Zen setup; provider scope extended by [ADR-015](#adr-015-source-tavily-and-exa-through-opencode).

**Context:** T001 verified OpenCode 2.4.1's V2 plugin surface: `integration.connection.active(id)` and `resolve(connection)` return key or OAuth credentials for the declared ids. The four-provider plugin design (ADR-010) requires the extension to fetch OpenAI and Zen usage from those credentials, not from a local CLI file or a stored key. ADR-005's `~/.codex/auth.json` import couples the service to a machine-local file outside the approved plugin path; ADR-008 hid the providers because no verified login path existed.

**Decision:** Resolve only the four integration ids inside OpenCode. Map a key credential to `secret.apiKey` and an OAuth credential to `secret.accessToken`. OpenAI requires an OAuth access token plus an account id and sends `ChatGPT-Account-Id`; API-key-only OpenAI accounts are explicitly unsupported. Zen prefers `orgID`, falls back to `accountId`, stores the result in `secret.accountId`, and its adapter sends `x-org-id`. Never copy `refresh` or `expires`. No CLI auth-file reader and no service-side credential scan remain. The four key-entry forms are absent; their setup is the OpenCode sign-in.

**Alternatives rejected:** Keep the Codex CLI import (bypasses the plugin approval path, reads a machine-local file, does not work for a remote OpenCode); store keys for OpenAI/Zen (ADR-010's rejected fallback); read the OpenCode credential store directly from the service (ADR-002/009).

**Consequences:** OpenAI and Zen appear only when OpenCode has a usable credential; a missing credential is omitted from the panel. Live OpenAI and Zen checks passed on 2026-11-28. The plugin grant, not a host list, is the limit on which providers are read.


## ADR-015: Source Tavily and Exa through OpenCode

**Status:** Accepted (2026-11-25); extends ADR-010/014's provider scope and removes manual Tavily keys. The Exa normal-key display severity is superseded by [ADR-022](#adr-022-treat-exa-team-key-setup-as-a-warning), and custom connection storage is retired by [ADR-025](#adr-025-retire-custom-provider-support).

**Context:** The developer wants Tavily authenticated by the OpenCode server and Exa added as a supported provider. OpenCode exposes Tavily as an environment/key connection and ships an Exa integration with `EXA_API_KEY`. Keeping a second Tavily key in Quota settings would duplicate the credential the plugin handoff is meant to remove.

**Decision:** Treat Tavily and Exa as OpenCode-backed bridge providers alongside OpenRouter, Go, Zen and OpenAI. The plugin resolves each declared id; for an `env` connection it reads only the named environment variable inside OpenCode, and for Tavily/Exa it falls back to `TAVILY_API_KEY`/`EXA_API_KEY` when the integration is absent. No manual Tavily or Exa key form is offered. The service stores custom connections only. Exa's adapter reads the Team Management credit balance with the resolved key; a regular search key is reported as an auth error because Exa exposes that balance only to a team service key.

**Alternatives rejected:** Keep Tavily keys in the extension service (duplicate secret, violates the handoff); have the service read OpenCode env/auth (unsafe and outside the plugin scope); show Exa search counts without a quota API (invented data).

**Consequences:** Existing development Tavily connections are ignored rather than deleted. The bridge requires six unique provider entries. Exa credit data depends on a Team Management service key and the team feature; a normal `EXA_API_KEY` shows a named sign-in/credential error. Tavily is live-verified; Exa team-credit verification was skipped by the owner.


## ADR-016: Keep the settings UI framework-free

**Status:** Accepted (2026-11-25).

**Context:** The Quota settings page is a small extension-hosted iframe. The developer asked whether daisyUI or shadcn-vue would improve its appearance. The current UI is server-rendered HTML strings from a dependency-light TypeScript bundle; the settings bundle is loaded directly by the extension host.

**Decision:** Keep the vanilla TypeScript/CSS UI and improve it with the existing OpenChamber CSS custom properties. Use native controls, shared tokens, and small CSS-only states (`:hover`, `:focus-visible`, `:has`) rather than adding a component framework. Revisit only if the extension gains a build-time component pipeline and a second substantial surface.

**Alternatives rejected:** daisyUI requires Tailwind and a class-based build step; shadcn-vue requires Vue and a component build. Both would add runtime/build dependencies and a second styling system to a two-page extension for a modest visual gain.

**Consequences:** The settings page stays fast to load and consistent with the panel. Visual changes are limited to hand-written CSS, and contributors must follow the shared tokens instead of a component library's defaults.

## ADR-017: Hide unauthenticated providers and report problems in settings

**Status:** Accepted (2026-11-25); refines ADR-010/015's display boundary.

**Context:** A provider with no credential is not a quota source, and an invalid credential is not useful in the compact Quotas panel. Listing either as a normal provider makes the panel noisy and can expose an authentication failure where the user cannot act on it. The developer asked for authentication errors and setup guidance in Quota settings instead.

**Decision:** The Quotas panel lists only providers with an attempted credential that is not failing authentication. `unconfigured` and `not_configured` providers are never listed in the panel or in display settings. Authentication errors are omitted from the panel and shown in a provider status table inside Quota settings. That table lists only providers with an authentication attempt, its setup source, status, and any error message; a generic setup note explains that providers connect through OpenCode. A bridge that has never delivered a reading shows one restart notice rather than six provider rows.

**Alternatives rejected:** Showing unconfigured providers as disabled rows (not actionable and contradicts "never listed"); showing auth errors in the panel (the user cannot fix them there); hiding auth errors everywhere (no diagnosis path); listing every supported provider in settings (no-auth providers must not be listed).

**Consequences:** The panel and display selector no longer offer explicit selection of unconfigured providers; stale `explicitProviderSelections` remain harmless. Settings derives status from the existing snapshot, so no new wire field is needed. Provider rows and error text need to stay accessible in the settings table.

## ADR-018: Make the plugin coordinator lock provider-set-aware

**Status:** Accepted (2026-11-25); fixes the "plugin unavailable after approval" upgrade state.

**Context:** An OpenCode plugin instance takes a per-server coordinator lock so several plugin locations do not duplicate work. After the provider set changed from four to six, an older instance could keep a fresh lock while failing the new six-provider state validation, leaving the new instance unable to coordinate and the panel reporting the plugin as unavailable until OpenCode or OpenChamber restarted.

**Decision:** Store the provider ids in the lock file and validate them. A lock from a different provider set, or a legacy lock without a provider fingerprint, is taken over even when its heartbeat is fresh and its PID is alive. The old instance's token check prevents it from overwriting or deleting the replacement lock. The settings notice tells users to restart OpenCode or OpenChamber only when no bridge reading has arrived.

**Alternatives rejected:** Waiting for the 15-second stale timeout (the old instance keeps beating); lowering the heartbeat timeout (would allow duplicate coordinators); requiring a manual OpenCode restart after every provider change (poor upgrade path).

**Consequences:** Provider-set changes no longer strand the coordinator lock. Code-only changes with the same provider set still rely on OpenCode's normal plugin reload. Tests cover takeover of an old four-provider lock and a legacy lock without the fingerprint; a separate live upgrade check is not required.

## ADR-019: Serialize quota coordinator takeover

**Decision:** Serialize lock-file mutation with a short-lived loopback listener keyed by the lock path. Refuse a second live compatible owner and check ownership before fetching or publishing. An incompatible legacy lock can still be replaced.

**Rationale:** Atomic file replacement alone cannot serialize competing claims; a kernel-held guard releases automatically if its process dies. An unavailable guard defers the attempt rather than allowing two owners.

## ADR-020: Disclose plugin access in Extensions settings

**Decision:** Use the host’s Extensions settings to disclose the service and full OpenCode access before approval. The plugin still reads only its six declared providers. The README need not duplicate the permission disclosure.

## ADR-021: Scope quota requirements to OpenCode providers

**Status:** Accepted (2026-11-27); implementation retired by [ADR-025](#adr-025-retire-custom-provider-support).

**Decision (2026-11-27):** Remove custom connections from the requirements, task list, and acceptance criteria. Retire US4/AC1, US4/AC3, and T088. This supersedes ADR-003 and ADR-007 as scope commitments; the existing implementation and stored data are untouched.

**Rationale:** The feature covers credentials managed by OpenCode. Keeping a separate custom-key acceptance track would test functionality outside that scope. Windows ACL scope is covered by [ADR-024](#adr-024-rely-on-inherited-windows-acls-for-the-bridge-descriptor).

## ADR-022: Treat Exa team-key setup as a warning

**Status:** Accepted (2026-11-30); supersedes [ADR-015](#adr-015-source-tavily-and-exa-through-opencode)'s Exa auth-error display treatment.

**Context:** Exa exposes team credits only to a Team Management service key. A normal search key is valid for search but cannot read credits. Reporting it as an authentication failure hides the provider from Quota settings and overstates the problem; an Info label was too quiet and omitted the header warning.

**Decision:** A normal Exa key is a **warning-level** setup notice in the Quota settings status table. Exa remains omitted from Quotas because it has no readable credit balance, but it is not an authentication failure and does not trigger the header error control. A Team Management key produces the credit balance normally.

**Alternatives rejected:** Info-only (too quiet), auth failure (false severity and hides the row), header error indicator (reserved for error-level conditions).

**Consequences:** Exa appears as Warning in settings while other providers keep working. No credits are invented. Live team-credit acceptance was skipped by the owner.

## ADR-023: Use icon-only Quotas status with an error-only header control

**Status:** Accepted (2026-11-30); refines ADR-017 and REQ 3.

**Context:** Inline error and status text made Quotas verbose and shifted the layout when conditions changed. OpenChamber exposes status-control buttons beside the section header, but a status-control label is used for the visible text, `aria-label`, and tooltip alike.

**Decision:** Replace inline error and warning text with icon indicators. Row-level warnings expose details by hover or keyboard focus. Error-level panel conditions appear in a header control when status controls are available; activating it shows the details in a toast. Warning-level provider conditions stay in provider rows/settings and do not trigger the header control. If header controls are unavailable, the in-panel warning icon remains as a fallback. Header controls use glyph labels because the host cannot separate the visible label from its accessible text; toast details are descriptive.

**Alternatives rejected:** Inline error text (verbose and shifts layout), one header indicator for all severities (mixes warnings and errors), text header labels (adds clutter and violates the icon-only intent).

**Consequences:** Quotas stays compact and layout-stable. Header controls remain glyph-labelled until the host supports separate icon and accessible-label fields. Tests cover row focus/hover details, header order, and error-only visibility.

## ADR-024: Rely on inherited Windows ACLs for the bridge descriptor

**Status:** Accepted (2026-11-30); supersedes the Windows ACL verification gate.

**Context:** The descriptor contains a per-start bridge token and discovery metadata, not provider credentials. POSIX uses 0700/0600; Windows inherits the user profile ACL. Requiring a separate Windows ACL inspection added verification work without protecting provider accounts.

**Decision:** Rely on the inherited per-user profile ACL on Windows. Do not add a separate Windows ACL inspection gate. The descriptor and plugin lock contain no provider credentials; the bridge token only authorizes local quota state/readings.

**Alternatives rejected:** Mandatory live ACL inspection (no provider secret to protect), custom ACL installation (additional complexity), a shared machine-wide descriptor path (worse exposure).

**Consequences:** T080 is closed without a Windows ACL gate. Exposure is limited to local quota state or forged readings, not provider credentials. POSIX permissions remain stricter and tested.

## ADR-025: Retire custom provider support

**Status:** Accepted (2026-11-30); supersedes ADR-003 and ADR-007, and the custom-connection clauses of ADR-010/011/015/021.

**Context:** The credential handoff moved every supported provider to OpenCode-owned credentials. The remaining custom adapter, credential store, connection CRUD endpoints, service scheduler, settings actions and contract schema supported a provider path outside REQ 2. Keeping them left a second credential store and dead UI.

**Decision:** Remove custom provider support completely: the `custom` provider kind, adapter, `openchamber-quota-v1` contract, `connections.json` store and CRUD/test routes, service refresh scheduler, connection list/actions in Quota settings, and their tests. The service no longer reads `connections.json`; existing files are left untouched rather than deleted. Support remains exactly the six OpenCode-backed providers.

**Alternatives rejected:** Keep the dormant path (retains a secret store and maintenance surface outside the approved scope); migrate custom connections (no accepted requirement or verified endpoint); delete user files automatically (violates the no-automatic-wipe rule).

**Consequences:** The settings page shows only provider status and display controls. Snapshot kinds are limited to the six providers; old cache entries with other kinds are filtered on load so bridge history survives. No provider keys are stored by the service.

## ADR-026: Release every merge with a release-only tag commit

**Status:** Superseded by [ADR-028](#adr-028-version-the-default-branch-before-release).

**Context:** Every merge to the default branch should produce a GitHub release and increment the semantic version. The default branch `master` is protected with admin enforcement, so a workflow cannot commit a version bump back to it. The repository had no release automation or tags.

**Decision:** Run `.github/workflows/release.yml` on pushes to `master`/`main`. Derive the next version from conventional commits since the highest `vX.Y.Z` tag: patch by default, minor for `feat`, major for breaking changes (minor below `1.0.0`). Verify with typecheck, Bun tests, Playwright checks and the build. Create a release-only commit with the bumped `package.json` and rebuilt bundles, tag it, and publish a GitHub release with generated notes and a ZIP/SHA-256 asset. Do not push the release commit to the protected branch; the tag is the release source of truth. Manual dispatch may force a bump.

**Alternatives rejected:** Release-PR automation (does not release every merge); committing the bump to `master` (blocked by branch protection); a PAT or GitHub App bypass (adds a hidden credential and weakens branch protection); tagging the merge commit without a versioned tree (the release source would keep the old package version).

**Consequences:** `master`'s `package.json` is not updated by releases; release tags carry the bumped version. Every merge produces a tag and release. Reruns skip an existing release. Release tags are not ancestors of `master`, so use `git tag --list 'v*' --sort=-v:refname` rather than `git describe` to find the latest version.

## ADR-027: Distribute the OpenCode plugin from release tags

**Status:** Accepted (2026-12-01).

**Context:** A machine-specific plugin directory makes OpenCode config hard to share. OpenCode V2 can load a Git package pinned to a tag and scoped to a repository subdirectory.

**Decision:** Give the self-contained plugin its own manifest and version it with the extension in the existing merge release. The tag exposes `src/opencode-plugin/` as a standalone OpenCode package. OpenChamber continues to manage the bundled copy when installed through its extension UI.

**Rationale:** The two installs use the same bundle and release version. A separate npm publication would require registry ownership and publishing setup; the extension ZIP is not an OpenCode package target.
## ADR-028: Version the default branch before release

**Status:** Accepted (2026-12-01).

**Decision:** Keep `master` protected and as the default branch. Each release PR updates both manifests and checks in the generated bundles. CI validates the version and tags the merged commit, then publishes its ZIP and checksum. Conventional commits still suggest the next version locally; CI publishes the version in the manifests.

**Rationale:** A plain Git install reads the default branch, so the same version and bundles must be present there and at its release tag. No workflow writes to the protected branch.

## ADR-029: Share OpenCode's single sign-in for Go and Zen

**Status:** Accepted (2026-12-01).

**Context:** OpenCode V2 replaced its separate Go and Zen integrations with one **OpenCode** sign-in (`integration.connection.active("opencode")`); the plugin's `opencode-go` integration id no longer resolves. A Go subscription and Console pay-as-you-go usage are billed from that one account, while a Go-less account still has a valid credential for Zen.

**Decision:** Resolve both bridge rows from the `opencode` integration: the Go row keeps its own provider key, connection id, schedule and adapter, but shares `integrationId` with Zen (ADR-014's credential mapping still applies). When the shared credential is rejected by both Go endpoints, report Go as unconfigured rather than an authentication failure, because the likely cause is no Go entitlement; Zen reports the real credential failure. Console `go/status` product and meters still decide the values.

**Alternatives rejected:** Keeping a separate `opencode-go` integration lookup (unconfigured forever on V2); showing a non-Go account's Go row as an auth error in Quota settings (false failure the user cannot fix); listing a Go row with invented zero usage (violates ADR-021).

**Consequences:** Go appears whenever the signed-in OpenCode account has an active Go plan, with no second login. A revoked shared credential is visible through Zen's row; the Go row hides instead of duplicating the failure.

## ADR-030: Do not back off credential failures or delay their recovery

**Status:** Accepted (2026-12-04).

**Context:** Five consecutive `auth` failures put OpenAI at the fifteen-minute backoff cap. The user then signed in successfully, but the `credential.updated` event and the manual refresh were both rejected by that backoff, so the panel kept showing "OpenCode could not read the OpenAI credential" for about ten more minutes. The failing attempts never reached OpenAI's quota endpoint: credential resolution threw first, so there was no provider request to rate-limit. Waiting cannot fix a rejected credential; only a credential change can, and OpenCode already emits that change.

**Decision:** Only fetch failures count toward the one-to-fifteen-minute exponential backoff. An `auth` result keeps the normal five-minute cadence and does not escalate. Manual and credential-event triggers bypass the failure backoff but keep the 30-second floor, and every trigger still honors `Retry-After` (capped at 24 hours). A `credential.updated` or `credential.switched` event clears the failure state of every bridge row that shares the changed integration (Go and Zen share OpenCode's sign-in, [ADR-029](#adr-029-share-opencodes-single-sign-in-for-go-and-zen)) before the event-triggered cycle.

**Alternatives rejected:** One backoff for every error (simple, but delays recovery after the user fixes the cause); removing backoff for all errors (would hammer providers during a real outage); waiting for the next poll only (up to five minutes of stale auth error after sign-in).

**Consequences:** Recovery after a sign-in is bounded by the 30-second floor instead of the failure backoff. A permanently broken credential is retried at the normal five-minute cadence rather than escalating. `Retry-After` and the backoff for genuine fetch failures still protect providers. The scheduler test that asserted manual/event obey the failure backoff is replaced.
