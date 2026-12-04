# Interfaces

## Service transport and routes

The section uses `host.serviceRequest`. The service listens on `127.0.0.1:${OPENCHAMBER_SERVICE_PORT}`, caps JSON bodies at 64 KiB and requires the host-injected bearer on UI routes. Routes: `/health`, `/snapshot`, `/refresh`, `/settings`, `/bridge/state` and `/bridge/snapshot`. `/refresh` accepts no query parameters or nonempty body; provider filters return 400. No `/quota` route exists.

Bridge routes require a separate token from the protected descriptor; UI and bridge tokens cannot authenticate each other's routes, and unknown `/bridge/*` routes require the bridge token before returning 404.

## Refresh and bridge (ADR-010/012)

The plugin keeps the six OpenCode-backed credentials inside OpenCode and publishes quota only through `/bridge/state` and `/bridge/snapshot`.

`POST /refresh` returns `202 { accepted: true, requestId, deadlineAt }`; concurrent requests join one all-provider cycle. `/bridge/state` reports the server, six provider IDs, pending request ID/deadline (null when idle), refresh flag, provider minimums and server time.

`POST /bridge/snapshot` carries version, bound serverId, requestId (null for autonomous results), generatedAt and exactly six unique provider entries. The service rejects unknown fields, pending entries, wrong servers, undeclared/duplicate providers, stale results and obsolete request IDs before applying readings. Cached/error cycles acknowledge matching requests without changing sample timestamps. Manual and credential-event refreshes bypass the five-minute poll and the failure backoff but keep the 30-second floor; `Retry-After` is honored by all triggers (capped at 24 hours). Only fetch failures back off from 1–15 minutes; `auth` does not escalate, and a credential change clears the provider's failure state.

Discovery targets one second. Provider work is bounded to ten seconds after discovery, including sequential endpoints and body parsing; publication gets one second, service admission twelve seconds and the UI fifteen seconds. Cancellation checks prevent late results replacing newer readings. Provider failures return cache/timeout, not guaranteed fresh readings.


## Settings and discovery (ADR-011)

Clients of one server share `display.json` under `OPENCHAMBER_SERVICE_DATA_DIR`. `GET /settings` returns `{ version: 1, revision, selection }`. `PATCH /settings` takes `expectedRevision` and allow-listed changes; writes serialize atomically. A 409 returns the latest envelope so the client reapplies its intended edit. Connected clients reload within five seconds.

Keyed edits use `providerVisibility: { [providerId]: boolean }` and `windowSelection: { [providerId]: windowIds }`, preserving explicit choices without replacing other providers. An empty window list is explicit. Replacement `providers`/`windows` patches retain their original semantics.

Selection fields: `saved`, `providers`, `providerOrder`, `windows`, `collapsedProviders`, `collapsedQuota`, `hiddenBalances`, `cutoffPercent` (0–100, default 10), `resetTime` (relative/absolute), `quotaDisplay` (remaining/used), `encounteredBridgeProviders`, `initializedBridgeWindows`, `explicitProviderSelections` and `explicitWindowSelections`. Encounter alone never initializes windows. A new bridge provider is default-enabled unless a saved list explicitly omitted it; its windows initialize once only without an explicit choice, including a saved empty list. Clients cannot write tracking fields; no browser-instance preference key is authoritative.

`providerOrder` controls panel order. `collapsedProviders` reads as a list; a PATCH sends `changes.collapsedProviders` as `{ [providerId]: boolean }`, leaving unmentioned providers unchanged. `collapsedQuota` stores a window ID, `window:<id>`, `cap:<id>`, `balance:<id>`, `least-remaining` (needs two percentage windows) or `earliest-reset` (needs two distinct reset times). Hidden balances are not offered; a non-applicable choice falls back without changing the saved value.

The panel lists only attempted providers without authentication errors. Quota settings derives an attempted-provider status table from the same snapshot; unconfigured providers appear nowhere. Authentication errors appear only in that table ([ADR-017](ADR.md#adr-017-hide-unauthenticated-providers-and-report-problems-in-settings)); Exa’s Team Management key notice is shown there as **Warning**, not as an authentication error. The service owns the cache and settings; every UI window of a server shares one snapshot, cache and admitted refresh cycle.

`serverId` is a SHA-256 hex hash of the canonical extension data directory, not a UI client id. Discovery is `<serverId>.json` under POSIX `$XDG_CONFIG_HOME/openchamber-quota/bridges/` (default `~/.config`) or Windows `%LOCALAPPDATA%\openchamber-quota\bridges/`, containing version, serverId, loopback port, per-start bridge token, providers and createdAt. POSIX modes are 0700/0600; Windows relies on the inherited per-user profile ACL. The descriptor and lock contain no provider credentials. Cleanup removes only an entry owned by the matching serverId/token. The plugin binds an explicit option or a sole verified endpoint; several unselected servers are selection-required. A heartbeat lock admits one coordinator; followers do not fetch.


## Snapshot

Canonical [quota-snapshot.schema.json](contracts/quota-snapshot.schema.json): `{ version: 1, generatedAt, providers }`. Providers contain connectionId, kind, label, state, refreshing, windows, caps, balances and optional fetchedAt/error (error required in error state). Fixed bridge ids: `bridge-openrouter`, `bridge-opencode-go`, `bridge-opencode-zen`, `bridge-codex`, `bridge-tavily`, `bridge-exa`.

Windows carry remainingPercent/resetAt and optional durationSeconds/amounts/error. Caps carry used/limit/unit without reset; balances carry value/unit without bars. Invalid snapshots return sanitized errors, never upstream details. Settings/scheduler metadata stays outside the strict usage response.

Bridge failure keeps last-success usage/fetchedAt with an out-of-date notice; a restarted service labels restored samples the same way until a new bridge result arrives. A cached provider waiting for its next scheduled attempt remains visible with its stale notice; a never-read waiting placeholder is hidden. With no bridge reading ever received, the panel and settings show one restart notice instead of provider rows. Expired windows render sampled history with age, without live even-use estimation or fictitious refreshing. Missing OpenCode credentials remain `unconfigured` and are never listed; when none are signed in, the panel shows sign-in guidance. Auth failures are omitted from the panel, shown in settings, and never cached as successes.


## Compatibility and secrecy

Old development data need not be migrated and is not wiped automatically. Settings and cache persist across normal starts and reloads. The six providers’ credentials stay in OpenCode and out of the service, logs, and UI. There is no stored-key or custom-endpoint route.


## Errors

Sanitized envelope `{ error: { code, message, retryAt? } }`; codes: `not_configured`, `auth`, `rate_limited`, `timeout`, `network`, `bad_response`, `provider_error`. Refresh-budget expiry is a timeout; connection loss becomes bridge-unavailable history, not fabricated auth success.
