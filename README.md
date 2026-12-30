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

**Rate limits:** Connect the `azure` provider in [OpenCode](https://opencode.ai/docs/providers/#azure) and use it normally. A key or Entra inference sign-in works if the deployment returns Azure rate-limit headers on an ordinary HTTP response. Quotas shows the latest observed primary response, without mixing deployments or sending a probe. A value with unknown reset is shown as historical. Custom endpoints and native WebSocket responses are not observed. OpenCode V2's provider ID is `azure`; `AZURE_RESOURCE_NAME` and legacy `AZURE_COGNITIVE_SERVICES_RESOURCE_NAME` both name the inference resource.

**Regional allocation:** To opt in, open **Settings → Extensions → Quota display** and set **Azure quota subscription** (subscription ID), **Azure quota region** (such as `eastus2`) and **Azure quota meters** (one to eight comma-separated names such as `OpenAI.GlobalStandard.gpt-4o`). In a directly managed OpenCode config, use the [object form of the plugin entry](https://opencode.ai/docs/build/plugins/server/#options), with `package` pointing to the plugin and `options` containing `azureQuotaSubscription`, `azureQuotaRegion`, and `azureQuotaMeters`. Leave all three effective fields blank to disable.

Each field resolves independently: a nonblank plugin option wins; otherwise the OpenCode/OpenChamber process environment supplies `AZURE_QUOTA_SUBSCRIPTION`, `AZURE_QUOTA_REGION`, or `AZURE_QUOTA_METERS`. Set these variables in the environment that starts OpenCode/OpenChamber and reload the plugin or restart the process after changing them. If subscription is unset but both region and meters are supplied, the plugin captures the current signed-in Azure CLI default subscription using `az account show --query id --output tsv --only-show-errors` when the plugin loads or reloads; a manual quota refresh does not recapture it. Incomplete region or meter settings do not run that lookup. On the machine running OpenCode, install Azure CLI and sign in with `az login`; environment variables do not replace the CLI sign-in required for allocation, and API-key inference remains an independent row. The allocation bar shows how much quota has been assigned to deployments for the selected subscription, region and meter, in Azure's reported quota units. There is no reset. An inference API key cannot authorize this management read.

To check **effective permission** without listing your role memberships, run this in a local shell. Set `AZURE_QUOTA_SUBSCRIPTION` to the intended subscription ID and `AZURE_QUOTA_REGION` to the region slug in that shell first. The command neither changes the Azure account nor prints its ID or token:

```bash
url="https://management.azure.com/subscriptions/${AZURE_QUOTA_SUBSCRIPTION:?Set the subscription ID}/providers/Microsoft.CognitiveServices/locations/${AZURE_QUOTA_REGION:?Set the region slug}/usages?api-version=2025-06-01"
if num=$(az rest --method get --subscription "$AZURE_QUOTA_SUBSCRIPTION" --url "$url" \
  --query 'length(value)' --output tsv --only-show-errors 2>/dev/null); then
  printf 'Regional usage read succeeded (%s rows on the first page).\n' "$num"
else
  printf 'Regional usage read failed. Check the Azure sign-in, subscription and region; see Quota settings for details.\n' >&2
fi
```

To discover exact meter names, rerun the same `az rest` command with `` --query 'value[?limit > `0`].name.value' `` instead of `--query 'length(value)'`. Select the model/SKU meter for your deployment type. If Quota settings reports access denied, ask an Azure administrator to grant **Cognitive Services Usages Reader** at the **subscription** scope. An existing subscription **Reader** role also suffices. Resource and resource-group access alone do not grant this read. After signing in or correcting access, refresh Quotas; if the subscription came from the Azure CLI default and was missing or invalid, reload the plugin or restart OpenCode so the default can be captured again.

When the OpenCode plugin reloads changed allocation settings, it clears the previous reading before checking the new scope. Azure readings appear once both the extension and the OpenCode plugin are updated; during a staggered upgrade the six original providers still refresh.

## Make it yours

Open **Pages → Quota settings** to show, hide, or reorder providers, pick what each collapsed row shows, and switch between **Remaining** and **Used**. Quotas remembers which providers you collapsed when you reopen OpenChamber. Display settings are shared across windows on the same server. Quotas refreshes every five minutes in the background, even while its panel is closed; check **Provider status** in settings if authentication fails. When Quotas is folded, its Work Status header shows the most constrained provider window or cap.

If several OpenChamber servers run on one machine, set **Bridge server ID** under **Settings → Extensions → Quota display** (or the plugin's `bridgeServerId` option in a directly managed `opencode.jsonc`); otherwise the plugin binds only while exactly one bridge is live. Display settings and the last readings persist across restarts. Existing extension data is not wiped automatically, and OpenCode sign-ins are never changed.

<img src="docs/assets/quota-settings.png" width="690" alt="Quota settings with the provider status table, display controls, and the Tavily pay-as-you-go summary selected">

[Developer documentation](docs/README.md)

## License and credits

[MIT licensed](LICENSE). See [Credits](CREDITS.md) for acknowledgments and third-party notices.
