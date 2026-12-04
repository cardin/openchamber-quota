# Design

## Surface

Quotas is a separate Session/Work Status section; Quota settings is a Pages page. The extension adds no item to the built-in Usage area. Both are server-rendered iframes using shared CSS tokens with no component framework ([ADR-016](ADR.md#adr-016-keep-the-settings-ui-framework-free)). The provider header swaps its logo for a hover/focus chevron, keeps the logo-to-name span clickable, and leaves a collapsed summary on the provider row. The panel lists only attempted providers without authentication errors; Quota settings shows an attempted-provider status table and omits providers that were never configured ([ADR-017](ADR.md#adr-017-hide-unauthenticated-providers-and-report-problems-in-settings)). Error-level panel conditions appear as a `⚠` status control beside the Quotas header when the host supports status controls; clicking it shows the details in a toast. Warning-level conditions stay in provider rows/settings and do not trigger that control. Row-level warnings keep hover/focus tooltips, with an in-panel warning fallback when header controls are unavailable. The host lacks a separate icon/accessible-label field, so header glyphs remain the visible and accessible label.

## Implemented baseline

`src/section/` renders secret-free snapshots and polls snapshot/settings every five seconds; it refreshes on mount, manual action and reset. `src/settings/` edits revisioned server-shared settings. `src/service/` caches snapshots, publishes the bridge descriptor, admits all-provider cycles and merges complete results. `src/opencode-plugin/` resolves only the six OpenCode credentials, schedules each provider once, fetches inside OpenCode and posts secret-free complete results over the bridge.

Warning details float below their icon on hover/focus instead of taking a grid row. The section includes any tooltip overflow in its reported iframe height without shifting provider rows or bars.

The self-contained plugin bundle uses runtime built-ins only. Standalone OpenCode 2.4.2 loaded it and published six-provider cycles without credentials. Managed delivery, a complete live cycle, OpenAI, Zen, Tavily and remote OpenCode are verified; Exa credit verification was skipped by the owner. Credential events share the scheduler; the provider-set lock and loopback guard serialize coordinator takeover ([ADR-018](ADR.md#adr-018-make-the-plugin-coordinator-lock-provider-set-aware), [ADR-019](ADR.md#adr-019-serialize-quota-coordinator-takeover)).

## Acquisition and scheduling

An OpenCode plugin reads OpenRouter, Go, Zen, OpenAI, Tavily and Exa credentials inside OpenCode and sends complete six-provider readings to the service. Package approval covers the service and plugin together. The service stores no provider keys or custom endpoints ([ADR-025](ADR.md#adr-025-retire-custom-provider-support)).

All refreshes cover all sources. One per-provider scheduler handles every trigger: five-minute polls align to the earliest provider due time; manual/event refreshes bypass the failure backoff, keep a 30-second floor and honor `Retry-After`; only fetch failures back off from one to fifteen minutes, `auth` never escalates, and a credential change clears that provider's failure state ([ADR-030](ADR.md#adr-030-do-not-back-off-credential-failures-or-delay-their-recovery)). Cached/error cycles still acknowledge their request. Discovery, fetch and publication budgets are defined in [interfaces](INTERFACES.md) and [ADR-012](ADR.md#adr-012-refresh-all-providers-through-bounded-cache-aware-cycles).

Quotas works independently of Usage visibility. Last-success samples keep their age and an out-of-date notice through plugin outages and service restarts. A cached provider waiting for its next scheduled attempt remains visible as stale; only a never-read waiting placeholder is hidden. Expired windows stay historical: no invented reset, live even-use marker or endless refreshing message.


## Settings and discovery

`display.json` in the service data directory is authoritative for clients of that server. Clients submit revisioned field changes and retry conflicts without overwriting unrelated fields; old host.storage keys are neither read nor deleted. Provider encounter and first successful window initialization are separate, preserving explicit hides and empty window lists made before quota arrives. Defaults reconcile once on the server.

Provider order, collapse state and the collapsed-summary choice are independent settings. Quota settings stacks Providers and Display; readings stay in Quotas and healthy status rows leave Details blank. Servers have separate data and `<serverId>.json` discovery entries with ownership-checked cleanup and explicit binding (or a sole verified endpoint). One cache, snapshot and refresh cycle are shared by every UI window of a server; a server-bound lock admits one plugin coordinator.

Old development formats need no migration. Supported settings and cache persist, there is no automatic wipe, and OpenCode logins are untouched ([ADR-013](ADR.md#adr-013-no-pre-release-migration-obligation-or-automatic-wipe)).


## Providers and trust

Adapters normalize OpenRouter key/OAuth usage, Go Console meters with usage fallback, Zen per-model usage totals with optional budget caps, OpenAI ChatGPT usage, Tavily limits and Exa team credits. Exa’s normal-search-key limitation is shown as a warning in Quota settings, but it is not an authentication failure or an error indicator in Quotas. Resetting windows use actual resets; caps have no invented reset; balances have no bar. OpenAI and Zen credentials come from the plugin ([ADR-014](ADR.md#adr-014-source-openai-and-zen-from-opencode-credentials)); Zen's resolved organization id is carried in the ephemeral `secret.accountId` field. Go resolves the same shared OpenCode sign-in as Zen ([ADR-029](ADR.md#adr-029-share-opencodes-single-sign-in-for-go-and-zen)); without a Go entitlement the row stays unconfigured instead of reporting an auth failure.

Requests require HTTPS, reject redirects and use system trust. Shared HTTP errors keep `node:https` out of the plugin bundle. The cache and UI contain no provider credentials. The bridge descriptor has a separate per-start token and no provider credentials; Windows relies on the inherited per-user profile ACL. See [interfaces](INTERFACES.md) and [verification](TESTPLAN.md).
