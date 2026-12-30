<h1 align="center">Quota Display for OpenChamber</h1>

<p align="center">
  <img src="favicon.svg" width="64" height="64" alt="Quota Display icon">
</p>

See what you have left, when it resets, and whether you’re on pace—without leaving your OpenChamber session. Expand a provider for detailed bars, or collapse it to the one number you care about.

<img src="docs/assets/quotas-panel.png" width="300" alt="Expanded Quotas showing usage bars and reset times">
<img src="docs/assets/quotas-collapsed.png" width="300" alt="Collapsed Quotas with one summary per provider, including Tavily pay-as-you-go usage">

## Get started

Requires **OpenChamber 2.12.1 or later** on web or desktop. Not available in VS Code.
OpenCode and the OpenChamber server must run on the same machine to refresh OpenCode-backed quotas.

1. Go to **Settings → Extensions → Add extension** and enter `https://github.com/cardin/openchamber-quota`, select this folder, or upload a release ZIP.
2. Approve the local service (kept running in the background) and OpenCode plugin.
3. Connect your providers in OpenCode CLI
4. Reopen OpenChamber and look for **Quotas** in **Work Status**. If it’s hidden, use **Choose sections**.

The plain Git URL follows the default branch. To install a specific release, append `#vX.Y.Z` to the URL or use its ZIP from [GitHub Releases](https://github.com/cardin/openchamber-quota/releases).

### Configure the plugin directly in OpenCode

If you manage the plugin yourself, replace its local directory entry in `opencode.jsonc` with the tagged GitHub package:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": [
    "git+https://github.com/cardin/openchamber-quota.git#vX.Y.Z::path:src/opencode-plugin"
  ]
}
```

Use a [release tag that includes the plugin package](docs/RELEASE.md#opencode-plugin). Keep your other plugin entries. The OpenChamber extension is still needed to display quotas; if it already manages the bundled plugin on this OpenCode server, skip the manual entry.

OpenChamber’s **Install into OpenCode** button adds the bundled plugin’s absolute path to the global config, including when the extension was installed from GitHub. To use the remote package, replace the local entry with the tagged entry above and advance its tag when upgrading the extension.

If Quotas keeps reporting that the OpenCode plugin is unavailable, check that the configured quota-plugin folder still exists. Config sync can restore an old machine's absolute path after a local correction; keep machine-specific paths in your sync tool's local overrides, preserving the other plugin entries. The reference quota plugin can keep working while this separate plugin fails to load.

## Supported providers

**OpenRouter, OpenCode Go, OpenCode Zen, OpenAI, Tavily, Exa, and Azure Foundry.**

- OpenCode Go and OpenCode Zen use the one OpenCode sign-in; Go appears when your account has a Go plan
- OpenAI quota requires a ChatGPT sign-in in OpenCode
- Exa team credits require a Team Management service key, not a regular search key.

### Azure Foundry

Azure Foundry shows **month-to-date actual cost against your subscription's monthly cost budget**. With Azure CLI signed in, Quotas discovers the current default subscription automatically; no plugin options or environment variables are required.

- Cost comes from Azure Cost Management, not the budget's delayed `currentSpend`. The unique unfiltered monthly cost budget at subscription scope supplies the cap and currency.
- The compact **Monthly** row shows spend vs budget, budget remaining, and the visible monthly reset countdown or absolute date/time. Based on Azure Cost Management actual costs. Updates may lag by 12–24 hours; a subtle info button beside the Azure Foundry header explains that recent spending may be missing. Zero or multiple unfiltered monthly cost budgets are reported as actionable setup messages instead of guessed values.
- Azure cost refreshes every **four hours** in the background (well below Azure Cost Management's refresh and QPU limits). Every budget and Cost Management query request, including continuation pages, sends the stable non-sensitive header `ClientType: openchamber-quota`; without a ClientType, Azure Cost Management puts callers in a shared global default quota bucket with every other empty-ClientType caller, causing persistent 429s. Manual/event refreshes reuse the cached Azure reading for 15 minutes; `Retry-After`, all four Cost Management throttle headers (QPU, client type, entity and tenant), and the Consumption throttle header are honored, while other providers keep their five-minute cadence and 30-second manual floor.
- Install Azure CLI on the OpenCode machine, run `az login`, and select the intended subscription/tenant. Reload the plugin or restart OpenCode after changing the CLI default; refreshing Quotas does not recapture it.
- Grant **Cost Management Reader** at subscription scope (broader **Reader** also works). No role changes are made. An inference API key cannot read cost or budget.
- Azure inference rate limits and regional quota allocation are not displayed.

The plugin keeps subscription, budget and resource identifiers private and never sends them to the OpenChamber service. See [interfaces](docs/INTERFACES.md#azure-cost-and-budget) and [ADR-037](docs/ADR.md#adr-037-use-azure-cost-and-budget-not-quota-or-rate-limits) for API, scope and compatibility details.

## Make it yours

Open **Pages → Quota settings** to show, hide, or reorder providers, pick what each collapsed row shows, and switch between **Remaining** and **Used**. Quotas remembers which providers you collapsed when you reopen OpenChamber. Display settings are shared across windows on the same server. Most providers refresh every five minutes in the background while Azure cost refreshes every four hours; check **Provider status** in settings if authentication fails. When Quotas is folded, its Work Status header shows the most constrained provider window or cap.

If several OpenChamber servers run on one machine, set **Bridge server ID** under **Settings → Extensions → Quota display** (or the plugin's `bridgeServerId` option in a directly managed `opencode.jsonc`); otherwise the plugin binds only while exactly one bridge is live. Display settings and the last readings persist across restarts. Existing extension data is not wiped automatically, and OpenCode sign-ins are never changed.

<img src="docs/assets/quota-settings.png" width="690" alt="Quota settings with the provider status table, display controls, and the Tavily pay-as-you-go summary selected">

[Developer documentation](docs/README.md)

## License and credits

[MIT licensed](LICENSE). See [Credits](CREDITS.md) for acknowledgments and third-party notices.
