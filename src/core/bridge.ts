import type { BridgeProviderId, ProviderKind } from "./types.ts";

export type { BridgeProviderId } from "./types.ts";

export type BridgeProviderRow = {
  /** Quota provider key: schedule state, descriptor list and selection. */
  id: BridgeProviderId;
  /** OpenCode integration that owns the credential (ADR-029). */
  integrationId: string | null;
  connectionId: string;
  kind: ProviderKind;
  label: string;
};

export const AZURE_COST: BridgeProviderRow = {
  id: "azure-cost", integrationId: null, connectionId: "bridge-azure-cost", kind: "azure-cost", label: "Azure Foundry",
};

/**
 * Stable selection keys for the credentials OpenCode owns. The OpenCode
 * integration is what the plugin resolves; the connection id is what the
 * Quotas snapshot uses. Azure Foundry cost uses the local Azure CLI instead.
 */
export const BRIDGE_PROVIDERS: readonly BridgeProviderRow[] = [
  { id: "openrouter", integrationId: "openrouter", connectionId: "bridge-openrouter", kind: "openrouter", label: "OpenRouter" },
  { id: "opencode-go", integrationId: "opencode", connectionId: "bridge-opencode-go", kind: "opencode-go", label: "OpenCode Go" },
  { id: "opencode", integrationId: "opencode", connectionId: "bridge-opencode-zen", kind: "opencode-zen", label: "OpenCode Zen" },
  { id: "openai", integrationId: "openai", connectionId: "bridge-codex", kind: "codex", label: "OpenAI" },
  { id: "tavily", integrationId: "tavily", connectionId: "bridge-tavily", kind: "tavily", label: "Tavily" },
  { id: "exa", integrationId: "exa", connectionId: "bridge-exa", kind: "exa", label: "Exa" },
  AZURE_COST,
];

export const BRIDGE_PROVIDER_IDS: readonly BridgeProviderId[] = BRIDGE_PROVIDERS.map(
  (provider) => provider.id,
);
/** The six released providers carried by every descriptor and lock file. */
export const LEGACY_BRIDGE_PROVIDER_IDS: readonly BridgeProviderId[] = BRIDGE_PROVIDER_IDS.filter(
  (id) => id !== AZURE_COST.id,
);
/** Released v0.6 protocol 2 used two Azure quota rows; kept for six-provider compatibility. */
export const LEGACY_PROTOCOL2_PROVIDER_IDS: readonly BridgeProviderId[] = [
  ...LEGACY_BRIDGE_PROVIDER_IDS,
  "azure",
  "azure-allocation",
];
export const bridgeProviderIds = (version: 1 | 2 | 3): readonly BridgeProviderId[] =>
  version === 1 ? LEGACY_BRIDGE_PROVIDER_IDS : version === 2 ? LEGACY_PROTOCOL2_PROVIDER_IDS : BRIDGE_PROVIDER_IDS;
export const hasBridgeProviderSet = (value: unknown, version: 1 | 2 | 3): value is BridgeProviderId[] => {
  const known = bridgeProviderIds(version);
  return Array.isArray(value) && value.length === known.length && known.every((id) => value.includes(id));
};
export const LEGACY_PROTOCOL2_ROWS = {
  "bridge-azure-foundry": { connectionId: "bridge-azure-foundry", kind: "azure-foundry", label: "Azure Foundry · rate limits" },
  "bridge-azure-allocation": { connectionId: "bridge-azure-allocation", kind: "azure-allocation", label: "Azure Foundry · allocation" },
} as const;

export const isAllocationEpoch = (value: unknown): value is string | null =>
  value === null || (typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value));

export const POLLED_PROVIDER_IDS = BRIDGE_PROVIDER_IDS;

/** Exa exposes team credits only to a Team Management service key. */
export const EXA_TEAM_KEY_MESSAGE =
  "Exa needs a Team Management service key in OpenCode to read credits.";

export const BRIDGE_ROWS = new Map<BridgeProviderId, BridgeProviderRow>(
  BRIDGE_PROVIDERS.map((provider) => [provider.id, provider]),
);

export const BRIDGE_CONNECTION_IDS: readonly string[] = BRIDGE_PROVIDERS.map(
  (provider) => provider.connectionId,
);

export const bridgeRow = (id: string): BridgeProviderRow | undefined =>
  BRIDGE_ROWS.get(id as BridgeProviderId);

export const isBridgeConnectionId = (id: string): boolean =>
  BRIDGE_PROVIDERS.some((provider) => provider.connectionId === id);

export const isBridgeProviderId = (value: unknown): value is BridgeProviderId =>
  typeof value === "string" && (BRIDGE_PROVIDER_IDS as readonly string[]).includes(value);

/** Every bridge row that resolves credentials from one OpenCode integration (ADR-029). */
export const bridgeRowsForIntegration = (integrationID: string): BridgeProviderRow[] =>
  BRIDGE_PROVIDERS.filter((provider) => provider.integrationId === integrationID);

export const BridgeTiming = {
  fetchIntervalMs: 300_000,
  statePollMs: 1_000,
  fetchTimeoutMs: 10_000,
  publicationAllowanceMs: 1_000,
  refreshTimeoutMs: 12_000,
  sectionWaitMs: 15_000,
  staleAfterMs: 600_000,
} as const;

/** Service-owned provider refresh limits: five minutes for OpenCode providers. */
export const PROVIDER_MIN_INTERVAL_MS = 300_000;
/**
 * Azure Cost Management refreshes data roughly every four hours. Polling at
 * that cadence stays far below Cost Management QPU quotas and avoids 5-minute
 * request spam.
 */
export const AZURE_COST_FETCH_INTERVAL_MS = 4 * 60 * 60_000;
/** One hour of grace past the Azure schedule covers publication/clock jitter. */
export const AZURE_COST_STALE_GRACE_MS = 60 * 60_000;
/** Azure cached cost stays fresh for its four-hour cadence plus one-hour grace. */
export const AZURE_COST_STALE_AFTER_MS = AZURE_COST_FETCH_INTERVAL_MS + AZURE_COST_STALE_GRACE_MS;
/**
 * Manual/event refreshes still get a safe provider-specific floor for Azure
 * cost, so repeated clicks cannot bypass the cost-data cadence or throttle.
 */
export const AZURE_COST_EVENT_MIN_INTERVAL_MS = 15 * 60_000;
/** A manual or event-like refresh may bypass the five-minute wait, but not this floor. */
export const EVENT_MIN_INTERVAL_MS = 30_000;
export const providerFetchIntervalMs = (id: BridgeProviderId): number =>
  id === AZURE_COST.id ? AZURE_COST_FETCH_INTERVAL_MS : PROVIDER_MIN_INTERVAL_MS;
export const providerEventMinIntervalMs = (id: BridgeProviderId): number =>
  id === AZURE_COST.id ? AZURE_COST_EVENT_MIN_INTERVAL_MS : EVENT_MIN_INTERVAL_MS;
export const providerStaleAfterMs = (kind: ProviderKind): number =>
  kind === AZURE_COST.kind ? AZURE_COST_STALE_AFTER_MS : BridgeTiming.staleAfterMs;

export const bridgeMinimums = (version: 1 | 2 | 3 = 3): Partial<Record<BridgeProviderId, number>> => {
  const result: Partial<Record<BridgeProviderId, number>> = {};
  for (const id of bridgeProviderIds(version)) result[id] = providerFetchIntervalMs(id);
  return result;
};

/** Repeated failures back off from one minute to fifteen minutes. */
export const BACKOFF_FIRST_MS = 60_000;
export const BACKOFF_MAX_MS = 15 * 60_000;
export const backoffMs = (failures: number): number =>
  failures <= 0 ? 0 : Math.min(BACKOFF_MAX_MS, BACKOFF_FIRST_MS * 2 ** (failures - 1));
/** A provider Retry-After cannot stall a provider for more than a day. */
export const RETRY_WAIT_MAX_MS = 24 * 60 * 60_000;
