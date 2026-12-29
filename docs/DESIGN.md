# Design

## Surface

Quotas is a Work Status section; Quota settings is a Pages page. Both are server-rendered iframes using shared CSS tokens with no component framework ([ADR-016](ADR.md#adr-016-keep-the-settings-ui-framework-free)). Their bodies stay transparent so the host surface shows through, including the tinted Work Status card in newer OpenChamber builds ([ADR-034](ADR.md#adr-034-let-the-host-supply-the-panel-surface)). The panel lists only attempted providers without authentication errors; settings holds the attempted-provider status table and never lists unconfigured providers ([ADR-017](ADR.md#adr-017-hide-unauthenticated-providers-and-report-problems-in-settings)). Error and warning presentation follows REQ 3 ([ADR-023](ADR.md#adr-023-use-icon-only-quotas-status-with-an-error-only-header-control)). The manual refresh action is a header control revealed while the panel is hovered and kept briefly on the way to the header; keyboard focus reveals an in-panel fallback, and touch keeps it visible ([ADR-032](ADR.md#adr-032-reveal-the-header-refresh-action-while-the-panel-is-hovered)).

## Implemented baseline

`src/section/` renders secret-free snapshots and polls snapshot/settings every five seconds; opening Quotas loads the cached snapshot and requests a cycle only when no snapshot exists, while the reset timer and manual action still request refreshes ([ADR-033](ADR.md#adr-033-do-not-refresh-on-every-quotas-mount)); `src/settings/` edits revisioned server-shared settings; `src/service/` caches snapshots, publishes the bridge descriptor and merges complete results; `src/opencode-plugin/` resolves the six OpenCode credentials, schedules each provider, fetches inside OpenCode and posts secret-free results over the bridge. The self-contained plugin bundle uses runtime built-ins only; credential events share the scheduler, and the provider-set lock plus loopback guard serialize coordinator takeover ([ADR-018](ADR.md#adr-018-make-the-plugin-coordinator-lock-provider-set-aware), [ADR-019](ADR.md#adr-019-serialize-quota-coordinator-takeover)).

## Acquisition and scheduling

An OpenCode plugin reads the six providers' credentials inside OpenCode and sends complete readings to the service. Approval covers service and plugin together, and the service stores no provider keys ([ADR-025](ADR.md#adr-025-retire-custom-provider-support)). Refresh and failure rules are REQ 2 and [ADR-030](ADR.md#adr-030-do-not-back-off-credential-failures-or-delay-their-recovery); budgets are in [interfaces](INTERFACES.md) and [ADR-012](ADR.md#adr-012-refresh-all-providers-through-bounded-cache-aware-cycles).

Quotas is independent of Usage visibility. Last-success samples keep their age through outages and restarts. A reconnect that reports a scheduled wait clears the bridge outage notice without changing the sample timestamp. The service still marks ten-minute-old readings as stale, and expired windows stay historical.

## Settings and discovery

`display.json` in the service data directory is authoritative for clients of that server; clients submit revisioned changes and retry conflicts. Provider encounter and first successful window initialization are separate, preserving explicit hides and empty selections; defaults reconcile once. One cache, snapshot and refresh cycle are shared by every UI window, and a server-bound heartbeat lock admits one plugin coordinator. Servers have separate data and `<serverId>.json` discovery entries with ownership-checked cleanup and explicit binding (or a sole verified endpoint).

## Providers and trust

Adapters normalize OpenRouter key/OAuth usage, Go Console meters with usage fallback, Zen per-model totals with optional budget caps, OpenAI ChatGPT usage, Tavily limits and Exa team credits. Resetting windows use actual resets; a shorter window shows an earlier longer-window reset when the provider clears all usage with it; caps have no invented reset; balances have no bar. OpenAI and Zen credentials come from the plugin ([ADR-014](ADR.md#adr-014-source-openai-and-zen-from-opencode-credentials)); Zen's resolved organization id rides in the ephemeral `secret.accountId`. Go shares OpenCode's single sign-in with Zen ([ADR-029](ADR.md#adr-029-share-opencodes-single-sign-in-for-go-and-zen)); without a Go entitlement the row stays unconfigured. Exa's normal-key limitation is a settings warning, not an authentication failure.

Requests require HTTPS, reject redirects and use system trust. The cache, UI and bridge descriptor contain no provider credentials; the descriptor's separate per-start token only authorizes local bridge routes. Windows relies on the inherited per-user profile ACL. See [interfaces](INTERFACES.md) and [verification](TESTPLAN.md).
