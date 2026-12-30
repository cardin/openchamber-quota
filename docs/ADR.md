# Architecture Decisions

Superseded decisions are archived in [ADR-ARCHIVE.md](ADR-ARCHIVE.md); their stubs below keep anchor links.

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

**Status:** Superseded by [ADR-025](#adr-025-retire-custom-provider-support); scope was previously superseded by [ADR-021](#adr-021-scope-quota-requirements-to-opencode-providers). Full record: [ADR-ARCHIVE.md](ADR-ARCHIVE.md#adr-003-support-one-fixed-custom-provider-format).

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

**Status:** Superseded by [ADR-011](#adr-011-share-quota-settings-per-openchamber-server); its surviving selection defaults moved there. Full record: [ADR-ARCHIVE.md](ADR-ARCHIVE.md#adr-006-keep-selection-and-display-preferences-instance-scoped).

## ADR-007: Hide custom-provider setup until it can be verified

**Status:** Superseded by [ADR-021](#adr-021-scope-quota-requirements-to-opencode-providers) and retired by [ADR-025](#adr-025-retire-custom-provider-support). Full record: [ADR-ARCHIVE.md](ADR-ARCHIVE.md#adr-007-hide-custom-provider-setup-until-it-can-be-verified).

## ADR-008: Defer Codex and Zen setup; investigate OAuth logins

**Status:** Superseded for setup by [ADR-010](#adr-010-use-an-opencode-plugin-as-the-sole-credential-path) and [ADR-014](#adr-014-source-openai-and-zen-from-opencode-credentials); the adapters and live-verification caution stand. Full record: [ADR-ARCHIVE.md](ADR-ARCHIVE.md#adr-008-defer-codex-and-zen-setup-investigate-oauth-logins).

## ADR-009: Reuse OpenCode-held credentials through the quota-provider role

**Status:** Superseded by [ADR-010](#adr-010-use-an-opencode-plugin-as-the-sole-credential-path) for credential sourcing; the service architecture and secret-free snapshot stand. Full record: [ADR-ARCHIVE.md](ADR-ARCHIVE.md#adr-009-reuse-opencode-held-credentials-through-the-quota-provider-role).

## ADR-010: Use an OpenCode plugin as the sole credential path

**Status:** Accepted (2026-11-25); provider scope extended by [ADR-015](#adr-015-source-tavily-and-exa-through-opencode), and custom-key storage retired by [ADR-025](#adr-025-retire-custom-provider-support). [ADR-035](#adr-035-separate-azure-inference-rate-limits-from-allocation) adds a narrow Azure management credential exception.

**Context:** ADR-009's quota-provider role only hands credentials while one of OpenChamber's own usage readouts is visible. The extension's Quotas section must stay current when the built-in Usage area is hidden, and it must not keep a second copy of the four providers' credentials. The Quotas section is also the extension's own UI, so it can show each signed-in provider without adding a duplicate row to OpenChamber's Usage area.

**Decision:** Do not declare OpenChamber's quota-provider role. Ship an OpenCode plugin as part of the extension. The plugin uses only OpenRouter, OpenCode Go, Zen and Codex credentials inside OpenCode, fetches quota there and sends readings only to the service. The service never receives these four credentials; current Tavily/custom keys stay service-owned. Quotas is the only extension display, independent of Usage visibility. Package approval includes service and full-access plugin permissions together.

**Alternatives rejected:** The quota-provider role with the four providers (requires the Usage area visible, adds a duplicate row, hands credentials to the service); a stored-key fallback (duplicates the secret this work removes); service-side store reads (ADR-002/009); manual refresh only (does not keep the four current while Usage is hidden).

**Consequences:** Full-access plugin execution is trusted to obey the declared-provider limit; it is not host-enforced. After approval, plugin failure leaves historical quota with a notice; package rejection or withdrawal blocks service operation. Code/folder-only updates do not promise reapproval; new permissions do. Remote bridging remains unsupported. ADR-011/012/013 define settings, refresh budgets and pre-release persistence; ADR-015 extends the provider scope to six. This supersedes ADR-009 for credential sourcing; the local service and secret-free snapshot stand. Automated checks and managed live delivery pass; Exa credit verification was skipped by the owner.


## ADR-011: Share Quota settings per OpenChamber server

**Status:** Accepted (2026-11-25); supersedes ADR-006's instance-specific storage scope. The connection-store clause is retired by [ADR-025](#adr-025-retire-custom-provider-support).

**Context:** The developer wants all clients of one OpenChamber server to use the same Quota settings, not independent selections.

**Decision:** Keep one authoritative server-owned settings document and connection store. Clients apply field changes through the service with revision/conflict handling. Preserve explicit choices, and distinguish provider encounter from first successful window initialization. The ADR-006 selection defaults remain: a new provider is enabled, a new window type is opt-in, and non-reporting balances show unless hidden. Separate servers remain distinct; their plugin discovery must not overwrite or ambiguously select another server.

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

**Status:** Superseded by [ADR-028](#adr-028-version-the-default-branch-before-release). Full record: [ADR-ARCHIVE.md](ADR-ARCHIVE.md#adr-026-release-every-merge-with-a-release-only-tag-commit).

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

**Context:** Five consecutive `auth` failures put OpenAI at the fifteen-minute backoff cap. A successful sign-in then could not clear it: the `credential.updated` event and a manual refresh were both rejected by the same backoff. The failed attempts never reached the provider's quota endpoint, so there was no request to rate-limit; only a credential change can fix a rejected credential.

**Decision:** Only fetch failures count toward the one-to-fifteen-minute backoff; `auth` keeps the normal five-minute cadence. Manual and credential-event triggers bypass the failure backoff but keep the 30-second floor, and every trigger honors `Retry-After` (capped at 24 hours). A credential event clears the failure state of every bridge row sharing the changed integration ([ADR-029](#adr-029-share-opencodes-single-sign-in-for-go-and-zen)). Azure Foundry cost uses the provider-specific four-hour cadence and 15-minute manual/event floor in [ADR-038](#adr-038-pace-azure-cost-and-honor-azure-throttle-headers).

**Alternatives rejected:** One backoff for every error (delays recovery after the user fixes the cause); no backoff for any error (hammers providers during an outage).

**Consequences:** Recovery after a sign-in is bounded by the 30-second floor (15 minutes for Azure cost under ADR-038). `Retry-After` and the backoff for fetch failures still protect providers.

## ADR-031: Share a longer window's reset with its shorter windows

**Status:** Accepted (2026-12-10).

**Context:** OpenAI clears all of an account's usage when the 7d window resets, so the 5h window refreshes with the weekly reset even though the usage endpoint still reports the 5h window's own reset hours later. The panel showed the 5h row resetting in 4h45m while the 7d row reset in 52m, promising a 5h window that the weekly reset would replace first. Providers reset usage from their longer windows down; no adapter should have to encode that separately.

**Decision:** A window's shown reset is the earliest reset among it and every longer window of the same provider, because a reset that clears a longer window's usage clears the shorter windows built on it. The panel uses this effective reset for the countdown and for the expired/historical state; the remaining percentage and even-use estimate still follow the window's own schedule. The rule is provider-agnostic and applies to every provider.

**Alternatives rejected:** Keep per-window resets (the display contradicts the provider's shared reset); clamp in adapters (overwrites sampled reset data and substitutes the shared reset for the window's own everywhere); special-case OpenAI (the reset relationship is a quota-window property, not a provider quirk).

**Consequences:** A shorter window never shows a reset later than one that will clear it, and it turns historical with the window that resets it. Windows without a usable duration or reset time keep their own reset. Sampling, contracts and stored readings are unchanged.

## ADR-032: Reveal the header refresh action while the panel is hovered

**Status:** Accepted (2026-12-11).

**Context:** A refresh status control beside the Quotas header is always visible, and the host owns that header's styles. A guest frame cannot style or hover-gate a host-rendered control, and it cannot see pointer activity over the host header itself.

**Decision:** Keep the manual refresh action as a host header control and publish it only while the pointer is over the panel. When the pointer leaves through the top, keep it for a short grace period so it can be clicked in the header. Keep it always published on touch layouts. Show an in-panel fallback on keyboard focus, and use the in-panel hover/focus control on hosts without status controls.

**Alternatives rejected:** An always-visible header control (the clutter this change removes); moving the action permanently into the panel (wrong location); a guest-styled host header (the host does not expose it).

**Consequences:** The panel stays quiet at rest and the action appears in its original header position. Leaving the panel toward the header keeps it visible briefly; hovering only the bare host header without crossing the panel cannot reveal it because the frame receives no host header events.

## ADR-033: Do not refresh on every Quotas mount

**Status:** Accepted (2026-12-11).

**Context:** Collapsing and reopening Quotas remounts the section frame. Its startup posted `/refresh`, marked every provider refreshing and showed a spinner on each reopen. The service joined concurrent requests, and the plugin's 30-second floor served cached results, so no upstream flood occurred; but opens still created unnecessary manual cycles and could drive real fetches whenever the floor allowed.

**Decision:** On start, load `/snapshot` and `/settings` and show the cached snapshot. Request a cycle only when no snapshot is available, so a cold service can still prime itself. Manual refresh, reset-time and credential triggers keep their existing behavior.

**Alternatives rejected:** Keeping a refresh on every open (spinner noise and unnecessary manual cycles); never refreshing on mount (an empty service waits for its next scheduled cycle); a storage-based throttle (does not remove the request and adds client state).

**Consequences:** Reopening the panel is read-only and quiet. The scheduled provider cycles keep readings current (Azure cost follows ADR-038's four-hour cadence), and a provider outage still shows cached data with its notice. The first open of an empty service still requests one cycle.

## ADR-034: Let the host supply the panel surface

**Status:** Accepted (2026-12-29).

**Context:** Newer OpenChamber hosts render Work Status sections in a tinted tile whose iframe is transparent. The section CSS painted an opaque `--oc-bg` body background, so the frame showed as a darker rectangle inside the tile.

**Decision:** Keep the Quotas and Quota settings iframe bodies transparent and let the host supply the surface colour. Do not paint a background token inside the frame.

**Alternatives rejected:** Matching the tile tint with a CSS `color-mix` of theme tokens (couples the extension to host chrome that can change); asking the host for a new tile token (unnecessary when transparency already composites correctly).

**Consequences:** The section blends into the host Work Status card and page surfaces in current and older hosts; the host owns surface colour changes. The section benchmark marker continues to use `--oc-bg` for its cut-out line.

## ADR-035: Separate Azure inference rate limits from allocation

**Status:** Superseded by [ADR-037](#adr-037-use-azure-cost-and-budget-not-quota-or-rate-limits) (2026-12-30); preserved as history. At acceptance it was verified by 309 Bun tests, 12 Chrome checks, independent correctness review with no findings, and a local OpenCode V2 smoke combining synthetic inference headers with a live signed-in, read-only ARM allocation read.

**Context:** A Foundry deployment can publish rate limits in ordinary inference responses. That key does not authorize the Azure Resource Manager (ARM) regional usage API. The regional endpoint requires an Azure management token and returns subscription allocation, including meters unrelated to any configured deployment.

**Decision:** The OpenCode plugin observes a single latest, qualifying primary Azure inference HTTP response and publishes only normalized rate-limit values and the sample time. No quota probe performs inference. An independent, opt-in allocation row uses the same machine's signed-in Azure CLI to request an ARM token and read configured public-cloud subscription/region meters. A real ARM request is the permission check. Keep IDs, credentials and raw responses out of quota bridge state. Prefer Cognitive Services Usages Reader at subscription scope; existing subscription Reader also works. No role changes are made.

**Alternatives rejected:** A scheduled inference probe (uses the deployment); reading Azure API keys or sending them to ARM (not authorized); unscoped subscriptions/resource discovery (unnecessary privilege and ambiguous scope); combining rates with allocation (different meanings); guessing bare reset units or inventing a window (unreliable).

**Consequences:** The six existing credential sources still use OpenCode's integration surface. ADR-010 and ADR-025 retain their no-key-storage and no-custom-endpoint decisions. Azure allocation is the only CLI credential exception. Inference visibility depends on an HTTP response and supported headers; it is not subscription headroom or a quota forecast. The bridge negotiates Azure support without replacing the released six-provider contract. Both peers use the same coordinator lock fingerprint to avoid displacing each other during staggered upgrades. An opaque allocation epoch invalidates old-scope caps before the refresh scheduler starts new work.

## ADR-036: Resolve Azure allocation settings from environment and CLI default

**Status:** Superseded by [ADR-037](#adr-037-use-azure-cost-and-budget-not-quota-or-rate-limits) (2026-12-30); preserved as history.

**Context:** Requiring all three allocation values in OpenCode plugin options duplicates values users already set for local Azure work. Region and meters still define an explicit opt-in scope, while the Azure CLI already records a signed-in default subscription on the OpenCode machine.

**Decision:** Resolve `azureQuotaSubscription`, `azureQuotaRegion`, and `azureQuotaMeters` per field: a nonblank plugin option wins, otherwise the matching `AZURE_QUOTA_SUBSCRIPTION`, `AZURE_QUOTA_REGION`, or `AZURE_QUOTA_METERS` process environment variable applies. Blank after both disables allocation without any Azure CLI or ARM call. If subscription remains blank while region and meters are both present, query `az account show --query id --output tsv --only-show-errors` with the existing bounded safe CLI runner and Windows command pattern, validate the UUID, and keep it only in the private scope fingerprint. Incomplete region or meters never trigger the lookup. Resolve and capture the CLI default when the plugin loads or reloads; routine quota refreshes reuse it. CLI and invalid-output failures become sanitized actionable errors, and Azure CLI sign-in is still required for management tokens.

**Alternatives rejected:** Reading OpenCode's stored Azure API keys or sending a key to Azure Resource Manager; invoking the CLI on every refresh (surprising account changes and repeated process cost); defaulting the subscription when the user has not supplied both region and meters (implicit opt-in); forwarding subscription IDs or CLI stderr over the bridge; requiring a permanently exported subscription when the user already selected an Azure CLI default.

**Consequences:** Plugin options override environment per field, and environment variables must exist in the OpenCode/OpenChamber process when the plugin loads or reloads. Changing environment or the Azure CLI default takes effect on plugin reload or restart, not on a manual quota refresh. API-key inference remains independent of this management sign-in. Existing validation, scope invalidation, private fingerprinting, and durable epoch persistence remain unchanged.


## ADR-037: Use Azure cost and budget, not quota or rate limits

**Status:** Accepted (2026-12-30); supersedes [ADR-035](#adr-035-separate-azure-inference-rate-limits-from-allocation) and [ADR-036](#adr-036-resolve-azure-allocation-settings-from-environment-and-cli-default). Supersedes the Azure-specific scope of ADR-035/036 while preserving ADR-010/025's no-key-storage and no-provider-endpoint decisions.

**Context:** OpenChamber Quotas shows model-provider spend and quota for users. Azure inference rate-limit headers and regional subscription allocation are not costs or budget status: rate headers are per-deployment observations, and regional allocated quota is unrelated to money spent. The user's Azure workflow already has a signed-in Azure CLI default subscription, a subscription monthly cost budget, and live actual costs from Cost Management. The user explicitly rejected the earlier Azure quota/rate-limit direction.

**Decision:** Remove both Azure quota rows (passive inference rate-limit observation and regional allocation) and all `AZURE_QUOTA_*`/plugin-option inputs from behavior and UI. Provide one automatically enabled Azure Foundry cost/budget provider for the signed-in Azure CLI default subscription: resolve the default at plugin load/reload, list subscription budgets with the Consumption Budgets API, select the unique active unfiltered monthly cost budget as the cap and currency, and sum actual month-to-date cost from the Cost Management query API (Daily PreTaxCost by currency, never the budget's stale currentSpend). Publish one resetting monthly budget window with a compact `Monthly` label, flexible bar, emphasized current amount, muted budget denominator, spend vs budget, visible reset countdown or absolute reset time (matching the shared Reset time preference) included in tooltip/accessible description, and month duration. A historical Azure row (including cached ok + 429 error) with a known future reset retains that reset text with last-known context and no benchmark; expired resets stay `past` and unknown resets stay unset. Convey the static billing delay through a subtle header info disclosure (`About Azure cost data`, minimum 24px target, opens on hover, keyboard focus or tap, dismisses on Escape or outside tap) with the copy "Azure cost data can lag by 12–24 hours. Recent spending may be missing."; keep persistent row messaging for actionable errors, warnings or unusually stale data. Support budget/cost pagination with validated continuation links, currency matching, actionable zero/multiple/empty/error outcomes, safe bounded CLI execution (including Windows), HTTPS-only requests and sanitized diagnostics. Require **Cost Management Reader** (or broader **Reader**) at subscription scope; never modify roles. Keep subscription, budget, resource, credentials and raw payloads private; only normalized cost/budget values and the static disclosure cross the bridge. Use bridge protocol v3 for the new seven-provider set while keeping descriptor v1/v2 and legacy v2 snapshot acceptance so older peers preserve the six original providers without displaying stale Azure quota rows; old cached Azure quota rows are dropped. Preserve opaque scope-epoch clearing so changing the CLI default subscription cannot show old cost data.

**Alternatives rejected:** Keeping passive rate-limit headers (not cost/budget; not available to API-key or non-HTTP users); keeping regional allocation (different meaning from spend/budget; not user goal); requiring quota region/meter environment variables or custom config (zero-config default subscription and unique budget are sufficient; multiple budgets get actionable guidance rather than guessed selection); displaying the budget API's `currentSpend` (stale relative to Cost Management); accepting multiple currencies or budgets by mixing values; treating an inference API key as management credentials; polling Cost Management on every OpenCode inference; escalating breakage to older six-provider peers with a protocol change that old peers cannot parse.

**Consequences:** Azure Foundry is polled like other providers and no longer hooks native inference responses or requires quota configuration. Subscription/budget changes take effect on plugin reload/restart, while routine refreshes reuse the captured subscription; Azure cost cadence and throttle handling follow ADR-038. Billing data is delayed by Azure; the header info button states the 12–24 hour lag and possible missing recent spending, and settings uses "Based on Azure Cost Management actual costs. Updates may lag by 12–24 hours." Zero or multiple eligible budgets, old/filtered budgets, empty months, currency mismatch and denied roles are actionable status. Protocol v3 plus legacy v2 acceptance preserves the six original providers during staggered upgrades; no old Azure quota row remains visible. ADR-035/036 remain in history only.

## ADR-038: Pace Azure cost and honor Azure throttle headers

**Status:** Accepted (2026-12-30). Refines [ADR-037](#adr-037-use-azure-cost-and-budget-not-quota-or-rate-limits) for Azure cost cadence and the 30-second manual/event floor in [ADR-030](#adr-030-do-not-back-off-credential-failures-or-delay-their-recovery) for Azure cost only.

**Context:** Azure Cost Management recommends calling no more than once per day and refreshes data roughly every four hours; its QPU quotas are 12 per 10 seconds, 60 per minute and 600 per hour per tenant, with one QPU per month queried. The previous shared five-minute poll and 30-second manual/event floor allowed repeated cost/budget calls and live users saw 429 throttling. Azure REST API guidance (specs issue #24407) also documents that Cost Management calls without a `ClientType` header share one global default quota bucket with every other empty-ClientType caller, so a single well-behaved app can stay throttled by unrelated callers; the working local CLI helper avoids this by sending `ClientType: io-azure-costs`. Azure returns four Cost Management retry headers (`clienttype`, `entity`, `tenant`, `qpu`), a Consumption retry header, and standard `Retry-After`; the transport previously read only standard `Retry-After` (and later two of the custom headers). The shared ten-minute staleness cutoff would also mark a successful cached Azure reading historical for most of its four-hour window, hiding its reset countdown and benchmark.

**Decision:** Give Azure Foundry cost a dedicated four-hour scheduled interval (`AZURE_COST_FETCH_INTERVAL_MS`) and advertise it per provider in `providerMinimums` (other providers remain five minutes). Manual and credential/scope-triggered attempts for Azure cost use a 15-minute floor (`AZURE_COST_EVENT_MIN_INTERVAL_MS`) instead of the global 30-second floor, reusing the cached reading or returning without a call when inside the floor; scope invalidation clears the cached reading, resets failures and keeps Retry-After, while still waiting for the floor when the last attempt is recent. Keep cached Azure cost fresh for its four-hour cadence plus one-hour grace (`AZURE_COST_STALE_AFTER_MS` = 5 hours) while other providers remain stale after ten minutes; age past the applicable threshold, bridge unavailability and expired pending refreshes still mark samples stale and render them historical. Historical resetting windows (including cached ok + 429 Azure rows) retain the known future reset countdown or absolute text with last-known reset tooltip/accessible context, while still suppressing the benchmark/even-use estimate; expired resets remain `past`, unknown resets remain unset, and the accessible bar label includes the reset context. Send one stable, non-sensitive `ClientType: openchamber-quota` header on every Consumption budget and Cost Management query request including continuation pages; never embed a tenant, subscription, user or secret in it. Parse standard `Retry-After`, all four Cost Management throttle headers (`x-ms-ratelimit-microsoft.costmanagement-{qpu,clienttype,entity,tenant}-retry-after`), and `x-ms-ratelimit-microsoft.consumption-retry-after` as seconds or HTTP-date, honor the latest valid value, ignore malformed values, apply the existing 24-hour cap and never log or forward header values. A 429 without a usable throttle header keeps the existing bounded failure counter/backoff calculation with the effective four-hour scheduled floor; requests remain blocked by any active Retry-After on all trigger types.

**Alternatives rejected:** Keeping a five-minute Azure poll (wastes QPU and triggered throttling); making every provider four hours (delays OpenCode quota recovery); keeping a 30-second global manual floor for Azure cost (lets repeated clicks bypass Cost Management pacing); leaving ClientType unset or random (shares Azure's global empty-ClientType bucket or loses stable attribution); putting tenant/subscription/secret data in ClientType (leaks identifiers and is unnecessary); reading only standard `Retry-After` or only two custom headers (misses Azure-specific QPU/clienttype/entity/tenant/Consumption waits); picking the first header rather than the latest (risks retrying against another active limit); keeping the shared ten-minute stale cutoff (falsely marks cached Azure cost historical); never expiring Azure cached cost (missed refreshes would look live); exposing or logging throttle headers; adding live retry loops outside the scheduler.

**Consequences:** Normal Azure cost traffic is six refresh cycles per day (budget and cost reads per cycle), well below QPU quotas, while other providers keep their five-minute cadence. Azure Cost Management attributes this app's calls to its own `openchamber-quota` client bucket instead of the shared empty-ClientType default pool; budgets and every continuation page use the same stable value. Manual/event refreshes can request Azure cost at most once per 15 minutes; repeated clicks show the cached reading. Throttle responses preserve the server-provided wait up to 24 hours across manual and background cycles. Cached Azure cost remains live at 20 minutes and 2 hours with its reset countdown and benchmark, then becomes historical after five hours, on outage, or when a cached ok row carries a 429 error; historical rows keep the sampled value and known future reset countdown with last-known semantics but no benchmark, with expired resets shown as `past`, while other providers remain stale after ten minutes. Older services advertising a shorter Azure minimum are still clamped to four hours by the plugin scheduler; legacy v1/v2 peers never schedule Azure cost. Live ClientType/header verification remains fixture-tested while the tenant is throttled.
