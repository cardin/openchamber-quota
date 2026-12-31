# Objective
Let users see how much quota they have left and when it resets without leaving OpenChamber.

# Requirements

## REQ 1
For each displayed resetting window, show a colored quota bar, the even-use estimate, and the reset time. The estimate is the share that would remain or have been used if the window's quota were used evenly, on the same scale as the bar. If quota or reset time is missing, show a warning for that window; temporary unavailability counts as missing. If only the timing is missing, omit the estimate.

When a longer window resets, it also resets the shorter windows that share its usage, so a shorter window shows the earliest reset among it and the longer windows above it, never a later one. A passed shared reset makes the shorter window historical like the window that reset.

A spend cap or lifetime limit with a known maximum gets a bar without a reset or estimate; a prepaid balance is a number without a bar. Never invent a reset. A provider exposing none of these is ineligible under REQ 2.

Azure Foundry's monthly cost budget is a resetting window: month-to-date actual cost is the used amount, the budget amount is the limit in the budget currency, and its reset is the next calendar month. Its compact `Monthly` row has a flexible bar, emphasizes the current amount and mutes the budget denominator, and visibly shows the remaining time to reset (relative countdown or absolute date/time per the shared Reset time preference) without clipping, including when it wraps. The reset tooltip and accessible description include that countdown, and a subtle info button beside the header carries the billing-latency disclosure; persistent row notes are reserved for actionable errors, warnings, or unusually stale data. Azure quota allocations and inference rate-limit readings are not displayed.

Default to showing quota remaining. Users can choose to show quota used instead in Quota settings.

Freshness is provider-aware: OpenCode providers become stale after ten minutes, while Azure Foundry cost remains fresh through its four-hour scheduled interval plus one hour of grace (five hours). After the applicable threshold, or when the OpenCode plugin is unavailable or a pending refresh expires, keep the last sampled bar/value with its age and an out-of-date notice, even after the old reset time. A stale/historical resetting window whose known reset is still in the future keeps showing that reset countdown or absolute date/time in the reset field, with tooltip and accessible description marking it as the last known reset so it does not imply fresh headroom. Do not recalculate or show an even-use estimate/benchmark, invent a reset, or claim that refreshing is running when it is not. Expired resets keep showing `past`, unknown reset times stay unset, and the bar/accessible label includes the reset context even while historical.


## REQ 2
The plugin must support OpenRouter, OpenCode Go, OpenCode Zen, OpenAI, Tavily, Exa and Azure Foundry through OpenCode. A provider is in scope only when it exposes quota data the plugin can retrieve. Exa credit data requires a Team Management service key; a normal search key is warning-level setup guidance, not an authentication failure.

The approved plugin reads only declared providers’ credentials inside OpenCode, including Tavily and Exa environment credentials. It sends only quota readings and sanitized status to the service. Quota settings accepts no provider keys. Custom provider endpoints and service-stored provider keys are not supported.

Azure Foundry reports cost and budget instead of quota allocation or inference rate limits. With the machine's signed-in Azure CLI, the OpenCode plugin resolves the current default subscription when the plugin loads or reloads, reads month-to-date actual cost from Azure Cost Management, and selects the unique unfiltered monthly cost budget at subscription scope for the cap and currency. Budget and Cost Management query requests, including every continuation page, send the stable non-sensitive header `ClientType: openchamber-quota` with no tenant, subscription, or secret embedded; this avoids Azure's global shared empty-ClientType default quota bucket. The budget's `currentSpend` is not used as the spend source. If discovery finds no Azure CLI or no sign-in, Azure Foundry is unconfigured and omitted from both Quotas and Quota settings. Other CLI failures, zero or multiple eligible budgets, multi-currency or mismatched-currency costs, no reported rows, rate limits and denied reads produce sanitized actionable status without inventing values. Access is verified by the real reads, with Cost Management Reader (or broader Reader) at subscription scope the documented least-privilege role; no roles are modified. Azure CLI sign-in and subscription capture are independent of OpenCode inference keys. Subscription, budget and resource identifiers, raw responses and credentials do not cross the quota bridge; only normalized cost/budget values, reset, currency and a static billing-delay disclosure are sent. Scope changes clear the previous Azure cached reading through the existing opaque service epoch.

Providers that were never configured, or whose credential fails authentication, are never listed in the Quotas panel; authentication failures appear only in Quota settings. When none are signed in, the panel shows a sign-in hint. Waiting for the next attempt after reconnecting keeps a fresh cached reading visible without a warning or a last-updated message. Known provider errors and stale readings retain their notices. A never-read waiting placeholder or a never-connected plugin shows one restart notice instead of provider rows.

OpenChamber’s Extensions settings disclose the local service and the plugin’s full OpenCode access before approval. If the plugin has not connected after approval, the panel and settings ask for an OpenCode or OpenChamber restart. A plugin outage keeps eligible last readings; rejecting or disabling the package prevents service refresh.

Refresh always covers all providers. For polled quotas, each provider's scheduler chooses a fetch, cached result, or shared in-flight result at its own cadence: OpenCode providers normally refresh every five minutes, while Azure Foundry cost refreshes every four hours to match Azure Cost Management data updates and stay well below Cost Management QPU limits. A manual or credential-event refresh may bypass the poll wait and failure backoff, but keeps a provider-specific floor (30 seconds for OpenCode providers; 15 minutes for Azure cost) and always honors `Retry-After`. Azure cost also honors all four Azure Cost Management throttle headers (QPU, client type, entity and tenant) plus the Consumption throttle header on 429/retryable 503; all throttle dates are capped at 24 hours and header values are never logged or sent. Only fetch failures count toward the existing one-to-fifteen-minute backoff, bounded below by the provider's scheduled interval (four hours for Azure cost); `auth` never escalates, and credential/scope changes preserve the safe floor and any active `Retry-After`. Discovery, fetch and publication stay within the budgets in [interfaces](INTERFACES.md); they do not promise fresh quota during a provider outage. The local service keeps running while OpenChamber runs so scheduled readings continue while Quotas is closed; when the host callback is available, snapshot and settings changes are pushed to open frames. The plugin's optional bridge server id is edited through the extension's typed plugin option.

Opening or reopening Quotas uses the shared snapshot and does not force a provider refresh. Only a manual action, a reset time, a credential change or the scheduled cycle requests one.

Old development data need not be migrated and must not be wiped automatically. Supported settings and usage cache persist across normal restarts and reloads. OpenCode logins must remain untouched.


## REQ 3
The plugin must display its quota UI in OpenChamber's Session Panel. Use icon indicators for error and warning states instead of inline error text. Error-level panel conditions appear in a header control when the host supports status controls; clicking shows their details in a toast. Warning-level conditions stay in provider rows/settings and never trigger that control. Row-level warnings show details on hover or keyboard focus. Authentication failures in Quotas point to Quota settings; named authentication errors stay in the settings status table.

Manual refresh remains available in the open Quotas panel when switching projects, unless service approval is required. The refresh action appears in the header only while the panel is hovered, with a short grace period to reach it; keyboard focus reveals an in-panel fallback, and touch layouts keep the header action visible.

When the host supports status summaries, folding Quotas shows a short plain-text header summary of the least remaining visible fresh window or cap, in the chosen remaining/used terms and with the reset time when it fits within 60 characters. Show no summary without a fresh reading or when approval is required.

## REQ 4
Users must be able to choose which supported providers to display and, for each provider with multiple quota windows, which windows to display. They must be able to reorder and collapse providers in Quotas. A collapsed row shows one configured reading, including Tavily's reported pay-as-you-go usage, or an applicable window comparison (least remaining or earliest reset). Quota settings saves that choice.

Quotas remembers which providers are collapsed or expanded when the panel or OpenChamber is reopened.

All clients connected to one OpenChamber server share Quota settings. Different servers remain separate. First successful window data initializes defaults once and preserves explicit hides and empty window selections.
