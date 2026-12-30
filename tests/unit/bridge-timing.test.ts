import { describe, expect, test } from "bun:test";
import {
  AZURE_COST, AZURE_COST_EVENT_MIN_INTERVAL_MS, AZURE_COST_FETCH_INTERVAL_MS,
  BRIDGE_PROVIDERS, BridgeTiming, bridgeMinimums, providerEventMinIntervalMs,
  providerFetchIntervalMs,
} from "../../src/core/bridge.ts";
import { bridgeProviderMinimum } from "../../src/service/bridge.ts";

describe("bridge constants", () => {
  test("declares the fixed timing budgets", () => {
    expect(BridgeTiming).toEqual({
      fetchIntervalMs: 300_000,
      statePollMs: 1_000,
      fetchTimeoutMs: 10_000,
      publicationAllowanceMs: 1_000,
      refreshTimeoutMs: 12_000,
      sectionWaitMs: 15_000,
      staleAfterMs: 600_000,
    });
    expect("pendingPollMs" in BridgeTiming).toBe(false);
  });

  test("declares seven current and legacy provider row sets", () => {
    expect(BRIDGE_PROVIDERS.map((row) => row.id)).toEqual([
      "openrouter",
      "opencode-go",
      "opencode",
      "openai",
      "tavily",
      "exa",
      "azure-cost",
    ]);
    expect(BRIDGE_PROVIDERS.map((row) => row.connectionId)).toEqual([
      "bridge-openrouter",
      "bridge-opencode-go",
      "bridge-opencode-zen",
      "bridge-codex",
      "bridge-tavily",
      "bridge-exa",
      "bridge-azure-cost",
    ]);
    expect(BRIDGE_PROVIDERS.find((row) => row.id === "openai")?.label).toBe("OpenAI");
    expect(bridgeMinimums()).toEqual({
      openrouter: 300_000,
      "opencode-go": 300_000,
      opencode: 300_000,
      openai: 300_000,
      tavily: 300_000,
      exa: 300_000,
      "azure-cost": AZURE_COST_FETCH_INTERVAL_MS,
    });
    expect(AZURE_COST_FETCH_INTERVAL_MS).toBe(14_400_000);
    expect(AZURE_COST_EVENT_MIN_INTERVAL_MS).toBe(900_000);
    expect(providerFetchIntervalMs("azure-cost")).toBe(AZURE_COST_FETCH_INTERVAL_MS);
    expect(providerFetchIntervalMs("openrouter")).toBe(300_000);
    expect(providerEventMinIntervalMs("azure-cost")).toBe(AZURE_COST_EVENT_MIN_INTERVAL_MS);
    expect(providerEventMinIntervalMs("openrouter")).toBe(30_000);
    expect(bridgeProviderMinimum(AZURE_COST.id)).toBe(AZURE_COST_FETCH_INTERVAL_MS);
    expect(bridgeProviderMinimum("openrouter")).toBe(300_000);
    expect(bridgeMinimums(1)).toEqual({
      openrouter: 300_000,
      "opencode-go": 300_000,
      opencode: 300_000,
      openai: 300_000,
      tavily: 300_000,
      exa: 300_000,
    });
  });
});
