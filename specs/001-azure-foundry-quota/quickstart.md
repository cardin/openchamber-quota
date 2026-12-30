# Quickstart: Verify Azure Foundry quota

1. From the repository, install locked dependencies and run `bun run typecheck` and `bun test`.
2. Install this worktree's built extension in a local OpenChamber and associate its bundled plugin with OpenCode V2. Before using Azure, verify that the existing providers continue updating and no Azure allocation is configured.
3. During a normal user-requested Azure HTTP inference, open Quotas. If the deployment returns usable rate headers, expect the Azure Foundry row to show the latest observation's values. Use an already-planned inference only; do not paste keys or run a quota probe.
4. For allocation, sign in to Azure CLI on the OpenCode server machine. Follow the [README](../../README.md#azure-foundry) to select a subscription, region and known meter; refresh. A successful read publishes independent caps without reset. An Azure subscription with no effective usage permission should report guidance in Quota settings. The shell check prints only a count or sanitized result; make no Azure role changes to simulate denial.
5. Clear the three Azure allocation options and refresh. Other providers and passive Azure readings should continue independently.
