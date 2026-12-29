# Interfaces

## Service transport and routes

The section uses `host.serviceRequest`. The service listens on `127.0.0.1:${OPENCHAMBER_SERVICE_PORT}`, caps JSON bodies at 64 KiB and requires the host-injected bearer on UI routes. Routes: `/health`, `/snapshot`, `/refresh`, `/settings`, `/bridge/state` and `/bridge/snapshot`. `/refresh` accepts no query parameters or nonempty body; provider filters return 400. No `/quota` route exists. Bridge routes require a separate token from the protected descriptor; UI and bridge tokens cannot authenticate each other's routes, and unknown `/bridge/*` routes require the bridge token before returning 404.

The manifest sets `service.keepRunning: true`, so the host starts the service with OpenChamber and restarts it if it stops. After a successful `/refresh`, `/settings` patch or `/bridge/snapshot`, the service calls the host callback (`panels.emit`) with topic `snapshot` or `settings`; open extension frames reload that state and keep their five-second poll as fallback. Emit delivery failures are ignored. The manifest floor is OpenChamber `>=2.12.1` / `@openchamber/sdk` `2.12.1`. `opencodePlugin` is `{ entry: "src/opencode-plugin", options: [{ id: "bridgeServerId", type: "string", ... }] }`; OpenChamber renders it in Settings → Extensions, passes the effective value in the plugin's `ctx.options`, and hot-reloads the plugin. A directly managed plugin entry keeps using its own `bridgeServerId` option.

## Refresh and bridge (ADR-010/012)

The plugin keeps the six OpenCode credentials inside OpenCode and publishes quota only through `/bridge/state` and `/bridge/snapshot`. `POST /refresh` returns `202 { accepted: true, requestId, deadlineAt }`; concurrent requests join one all-provider cycle. `/bridge/state` reports the server, six provider IDs, pending request ID/deadline (null when idle), refresh flag, provider minimums and server time.

`POST /bridge/snapshot` carries version, bound serverId, requestId (null for autonomous results), generatedAt and exactly six unique provider entries. The service rejects unknown fields, pending entries, wrong servers, undeclared/duplicate providers, stale results and obsolete request IDs before applying readings. Cached/error cycles acknowledge matching requests without changing sample timestamps. Manual and credential-event refreshes bypass the poll and failure backoff but keep the 30-second floor; `Retry-After` is honored by all triggers (capped at 24 hours). The refresh and failure policy is REQ 2.

Discovery targets one second. Provider work is bounded to ten seconds after discovery, including sequential endpoints and body parsing; publication gets one second, service admission twelve seconds and the UI fifteen seconds. Cancellation checks prevent late results replacing newer readings. Provider failures return cache/timeout, not guaranteed fresh readings.

## Settings and discovery (ADR-011)

Clients of one server share `display.json` under `OPENCHAMBER_SERVICE_DATA_DIR`. `GET /settings` returns `{ version: 1, revision, selection }`; `PATCH /settings` takes `expectedRevision` and allow-listed changes. Writes serialize atomically; a 409 returns the latest envelope so the client reapplies its intended edit, and connected clients reload within five seconds.

Keyed edits use `providerVisibility: { [providerId]: boolean }` and `windowSelection: { [providerId]: windowIds }`, preserving explicit choices without replacing other providers; an empty window list is explicit. Replacement `providers`/`windows` patches retain their original semantics.

Selection fields: `saved`, `providers`, `providerOrder`, `windows`, `collapsedProviders`, `collapsedQuota`, `hiddenBalances`, `cutoffPercent` (0–100, default 10), `resetTime` (relative/absolute), `quotaDisplay` (remaining/used), `encounteredBridgeProviders`, `initializedBridgeWindows`, `explicitProviderSelections` and `explicitWindowSelections`. Encounter alone never initializes windows. A new bridge provider is default-enabled unless a saved list explicitly omitted it; its windows initialize once without an explicit choice, including a saved empty list. Clients cannot write tracking fields.

`providerOrder` controls panel order. `collapsedProviders` reads as a list; a PATCH sends `changes.collapsedProviders` as `{ [providerId]: boolean }`, leaving unmentioned providers unchanged. `collapsedQuota` stores `window:<id>`, `cap:<id>`, `balance:<id>`, `least-remaining` (two percentage windows) or `earliest-reset` (two distinct reset times). Hidden balances are not offered; a non-applicable choice falls back without changing the saved value.

The folded Work Status header summary is plain text (`GUEST_STATUS_SUMMARY_MAX` 60 characters) from the least remaining visible fresh window or cap, in remaining or used terms with reset time when it fits; it is cleared without a fresh reading or when approval is required, and keyed by the host's `statusScope` across project/session changes.

`serverId` is a SHA-256 hash of the canonical extension data directory. Discovery is `<serverId>.json` under POSIX `$XDG_CONFIG_HOME/openchamber-quota/bridges/` (default `~/.config`) or Windows `%LOCALAPPDATA%\openchamber-quota\bridges/`, with version, serverId, loopback port, per-start bridge token, providers and createdAt. POSIX modes are 0700/0600; Windows relies on the inherited per-user profile ACL. Cleanup removes only an entry owned by the matching serverId/token. The plugin binds an explicit option or a sole verified endpoint; several unselected servers are selection-required. A heartbeat lock admits one coordinator.

## Snapshot

Canonical [quota-snapshot.schema.json](contracts/quota-snapshot.schema.json): `{ version: 1, generatedAt, providers }`. Providers contain connectionId, kind, label, state, refreshing, windows, caps, balances and optional fetchedAt/error (error required in error state). Fixed bridge ids: `bridge-openrouter`, `bridge-opencode-go`, `bridge-opencode-zen`, `bridge-codex`, `bridge-tavily`, `bridge-exa`.

Windows carry remainingPercent/resetAt and optional durationSeconds/amounts/error. Caps carry used/limit/unit without reset; balances carry value/unit without bars. Invalid snapshots return sanitized errors, never upstream details. Settings and scheduler metadata stay outside the strict usage response. Supported settings and cache persist without an automatic wipe; the six credentials stay in OpenCode and out of the service, logs and UI.

## Errors

Sanitized envelope `{ error: { code, message, retryAt? } }`; codes: `not_configured`, `auth`, `rate_limited`, `timeout`, `network`, `bad_response`, `provider_error`. Refresh-budget expiry is a timeout; connection loss becomes bridge-unavailable history, not fabricated auth success.
