# Objective
Let users see how much quota they have left and when it resets without leaving OpenChamber.

# Requirements

## REQ 1
For each displayed resetting window, show a colored quota bar, the even-use estimate, and the reset time. The estimate is the share that would remain or have been used if the window's quota were used evenly, on the same scale as the bar. If quota or reset time is missing, show a warning for that window; temporary unavailability counts as missing. If only the timing is missing, omit the estimate.

When a longer window resets, it also resets the shorter windows that share its usage, so a shorter window shows the earliest reset among it and the longer windows above it, never a later one. A passed shared reset makes the shorter window historical like the window that reset.

A spend cap, lifetime limit, or Azure subscription allocation with a known maximum gets a bar without a reset or estimate; a prepaid balance is a number without a bar. Never invent a reset. A provider exposing none of these is ineligible under REQ 2.

Azure inference rate limits are observations of one deployment response, separate from subscription allocation. If a reset's timing is unavailable, show the last observed amount with a warning and omit it from the fresh summary. Never infer an even-use estimate without a known full window duration.

Default to showing quota remaining. Users can choose to show quota used instead in Quota settings.

When a reading is stale because the OpenCode plugin is unavailable, keep the last sampled bar/value with its age and an out-of-date notice, even after the old reset time. Do not recalculate an even-use estimate, invent a new reset, or claim that refreshing is running when it is not.


## REQ 2
The plugin must support OpenRouter, OpenCode Go, OpenCode Zen, OpenAI, Tavily, Exa and Azure Foundry through OpenCode. A provider is in scope only when it exposes quota data the plugin can retrieve. Exa credit data requires a Team Management service key; a normal search key is warning-level setup guidance, not an authentication failure.

The approved plugin reads only declared providers’ credentials inside OpenCode, including Tavily and Exa environment credentials. It sends only quota readings and sanitized status to the service. Quota settings accepts no provider keys. Custom provider endpoints and service-stored provider keys are not supported.

The plugin passively observes the qualifying ordinary Azure inference HTTP response from the latest request with usable rate data, without reading its key or starting inference. Separately, only when opted in to Azure allocation, the OpenCode plugin may use the same machine's signed-in Azure CLI to read the selected public-cloud subscription, region and quota meters. Allocation settings use per-field precedence: a nonblank explicit plugin option, otherwise the `AZURE_QUOTA_SUBSCRIPTION`, `AZURE_QUOTA_REGION`, or `AZURE_QUOTA_METERS` variable in the OpenCode/OpenChamber process environment. All effective fields blank disables allocation without an Azure CLI or ARM request. When subscription is still missing but region and meters are both supplied, the plugin may resolve the signed-in Azure CLI default subscription with `az account show --query id --output tsv --only-show-errors`, validating the UUID and reporting sanitized actionable sign-in or output errors; incomplete region or meter settings never invoke that lookup. The resolved scope is captured when the plugin loads or reloads, while the Azure CLI remains required for the management token. The effective regional usage request determines access; credentials, raw responses and Azure subscription/resource/deployment identifiers do not cross the quota bridge. The allocation row provides actionable permission guidance, and never modifies Azure roles or quota.

Providers that were never configured, or whose credential fails authentication, are never listed in the Quotas panel; authentication failures appear only in Quota settings. When none are signed in, the panel shows a sign-in hint. Waiting for the next attempt after reconnecting keeps a fresh cached reading visible without a warning or a last-updated message. Known provider errors and stale readings retain their notices. A never-read waiting placeholder or a never-connected plugin shows one restart notice instead of provider rows.

OpenChamber’s Extensions settings disclose the local service and the plugin’s full OpenCode access before approval. If the plugin has not connected after approval, the panel and settings ask for an OpenCode or OpenChamber restart. A plugin outage keeps eligible last readings; rejecting or disabling the package prevents service refresh.

Refresh always covers all providers. For polled quotas, each provider's scheduler chooses a fetch, cached result, or shared in-flight result at its normal five-minute cadence. A manual refresh or credential change may bypass the poll and the failure backoff, but keeps a 30-second floor and honors `Retry-After`; only fetch failures back off (one to fifteen minutes), and `auth` never escalates. Discovery, fetch and publication stay within the budgets in [interfaces](INTERFACES.md); they do not promise fresh quota during a provider outage. The local service keeps running while OpenChamber runs so scheduled readings continue while Quotas is closed; when the host callback is available, snapshot and settings changes are pushed to open frames. The plugin's optional bridge server id is edited through the extension's typed plugin option.

Opening or reopening Quotas uses the shared snapshot and does not force a provider refresh. Only a manual action, a reset time, a credential change or the scheduled cycle requests one. Receipt of a qualifying Azure inference response can publish a complete bridge result using the existing polling eligibility rules without forcing any provider fetch.

Old development data need not be migrated and must not be wiped automatically. Supported settings and usage cache persist across normal restarts and reloads. OpenCode logins must remain untouched.


## REQ 3
The plugin must display its quota UI in OpenChamber's Session Panel. Use icon indicators for error and warning states instead of inline error text. Error-level panel conditions appear in a header control when the host supports status controls; clicking shows their details in a toast. Warning-level conditions stay in provider rows/settings and never trigger that control. Row-level warnings show details on hover or keyboard focus. Authentication failures in Quotas point to Quota settings; named authentication errors stay in the settings status table.

Manual refresh remains available in the open Quotas panel when switching projects, unless service approval is required. The refresh action appears in the header only while the panel is hovered, with a short grace period to reach it; keyboard focus reveals an in-panel fallback, and touch layouts keep the header action visible.

When the host supports status summaries, folding Quotas shows a short plain-text header summary of the least remaining visible fresh window or cap, in the chosen remaining/used terms and with the reset time when it fits within 60 characters. Show no summary without a fresh reading or when approval is required.

## REQ 4
Users must be able to choose which supported providers to display and, for each provider with multiple quota windows, which windows to display. They must be able to reorder and collapse providers in Quotas. A collapsed row shows one configured reading, including Tavily's reported pay-as-you-go usage, or an applicable window comparison (least remaining or earliest reset). Quota settings saves that choice.

Quotas remembers which providers are collapsed or expanded when the panel or OpenChamber is reopened.

All clients connected to one OpenChamber server share Quota settings. Different servers remain separate. First successful window data initializes defaults once and preserves explicit hides and empty window selections.
