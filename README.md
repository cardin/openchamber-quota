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

Azure Foundry has two independent readings:

- **Rate limits:** Use the `azure` provider in [OpenCode](https://opencode.ai/docs/providers/#azure) with an API key or Entra sign-in. A normal inference request that returns Azure rate-limit headers updates the row; Quotas never sends a probe or extra inference. Custom endpoints and WebSocket traffic are not observed, and an unknown reset is shown as historical.
- **Regional allocation:** Opt in with `AZURE_QUOTA_REGION` and `AZURE_QUOTA_METERS` in the OpenCode/OpenChamber process environment or the plugin settings. Set `AZURE_QUOTA_SUBSCRIPTION` to choose a subscription; if omitted while region and meters are present, the signed-in `az` default is captured when the plugin loads or reloads. Manual refresh does not recapture it. Nonblank plugin options override the environment per field; all fields blank disables allocation with no Azure CLI calls.

**Allocation setup**
- Install Azure CLI on the OpenCode machine and run `az login`. An inference API key cannot read allocation and does not replace this sign-in.
- Use **Cognitive Services Usages Reader** at subscription scope (subscription **Reader** also works). Resource or resource-group roles alone are insufficient.
- `AZURE_QUOTA_METERS` accepts 1–8 comma-separated model/SKU names, for example `OpenAI.GlobalStandard.gpt-4o`. Quotas shows the current scope's allocation in Azure quota units with no reset. The subscription ID stays private and is never sent to the service.

To discover meter names, set `AZURE_QUOTA_SUBSCRIPTION` and `AZURE_QUOTA_REGION` in your shell, then run this read (it also verifies effective permission):

```bash
az rest --method get --url "https://management.azure.com/subscriptions/$AZURE_QUOTA_SUBSCRIPTION/providers/Microsoft.CognitiveServices/locations/$AZURE_QUOTA_REGION/usages?api-version=2025-06-01" \
  --query 'value[?limit > `0`].name.value' --output tsv --only-show-errors
```

After changing settings or signing in, refresh Quotas; if a CLI-default subscription was missing or invalid, reload the plugin or restart OpenCode. Full precedence, error and scope rules: [interfaces](docs/INTERFACES.md#azure-options-and-quota-readings) and [ADR-036](docs/ADR.md#adr-036-resolve-azure-allocation-settings-from-environment-and-cli-default).

## Make it yours

Open **Pages → Quota settings** to show, hide, or reorder providers, pick what each collapsed row shows, and switch between **Remaining** and **Used**. Quotas remembers which providers you collapsed when you reopen OpenChamber. Display settings are shared across windows on the same server. Quotas refreshes every five minutes in the background, even while its panel is closed; check **Provider status** in settings if authentication fails. When Quotas is folded, its Work Status header shows the most constrained provider window or cap.

If several OpenChamber servers run on one machine, set **Bridge server ID** under **Settings → Extensions → Quota display** (or the plugin's `bridgeServerId` option in a directly managed `opencode.jsonc`); otherwise the plugin binds only while exactly one bridge is live. Display settings and the last readings persist across restarts. Existing extension data is not wiped automatically, and OpenCode sign-ins are never changed.

<img src="docs/assets/quota-settings.png" width="690" alt="Quota settings with the provider status table, display controls, and the Tavily pay-as-you-go summary selected">

[Developer documentation](docs/README.md)

## License and credits

[MIT licensed](LICENSE). See [Credits](CREDITS.md) for acknowledgments and third-party notices.
