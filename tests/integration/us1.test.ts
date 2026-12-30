import { describe, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { SnapshotService } from "../../src/service/snapshot.ts";
import { SettingsService } from "../../src/service/settings.ts";
import { BridgeService } from "../../src/service/bridge.ts";
import { NOW } from "../fixtures/provider.ts";
import { bridgeProviderFixture, bridgeProviders, bridgeSnapshotFixture } from "../fixtures/bridge.ts";
import { bridgeUnavailableMessage, bridgeWaitingMessage } from "../../src/core/snapshot-merge.ts";
import { BridgeTiming } from "../../src/core/bridge.ts";
import { DEFAULT_SELECTION, type ProviderSnapshot } from "../../src/core/types.ts";
import { renderProvider } from "../../src/section/view/window.ts";

describe("US1 integration", () => {
  test("an installed six-provider cache survives the Azure cost provider addition", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "quota-int-azure-upgrade-"));
    try {
      const baseline = bridgeProviders().slice(0, 6);
      await writeFile(path.join(dir, "cache.json"), JSON.stringify({
        version: 1,
        generatedAt: new Date(NOW).toISOString(),
        providers: baseline,
        bridgeConnected: true,
      }));
      const service = new SnapshotService({ dataDir: dir, now: () => NOW });
      await service.loadCache();
      const snapshot = service.getSnapshot();
      expect(snapshot.providers).toHaveLength(7);
      expect(snapshot.providers.slice(0, 6).map((provider) => provider.fetchedAt)).toEqual(
        baseline.map((provider) => provider.fetchedAt),
      );
      expect(snapshot.providers.slice(6).map((provider) => provider.kind)).toEqual(["azure-cost"]);
      expect(snapshot.providers.slice(6).map((provider) => provider.state)).toEqual(["unconfigured"]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  test("old Azure quota cache entries are dropped without showing leftover rows", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "quota-int-azure-old-cache-"));
    try {
      const baseline = bridgeProviders().slice(0, 6);
      await writeFile(path.join(dir, "cache.json"), JSON.stringify({
        version: 1,
        generatedAt: new Date(NOW).toISOString(),
        providers: [
          ...baseline,
          { connectionId: "bridge-azure-foundry", kind: "azure-foundry", label: "Azure Foundry · rate limits",
            state: "ok", windows: [{ id: "tokens", label: "Tokens", remainingPercent: 50, resetAt: new Date(NOW).toISOString() }],
            caps: [], balances: [], fetchedAt: new Date(NOW).toISOString(), refreshing: false },
          { connectionId: "bridge-azure-allocation", kind: "azure-allocation", label: "Azure Foundry · allocation",
            state: "ok", windows: [], caps: [{ id: "meter", label: "meter", used: 1, limit: 2, unit: "quota units" }],
            balances: [], fetchedAt: new Date(NOW).toISOString(), refreshing: false },
        ],
        bridgeConnected: true,
        bridgeVersion: 2,
      }));
      const service = new SnapshotService({ dataDir: dir, now: () => NOW });
      await service.loadCache();
      const providers = service.getSnapshot().providers;
      expect(providers.map((entry) => entry.connectionId)).not.toContain("bridge-azure-foundry");
      expect(providers.map((entry) => entry.connectionId)).not.toContain("bridge-azure-allocation");
      expect(providers).toHaveLength(7);
      expect(providers[6]).toMatchObject({ connectionId: "bridge-azure-cost", kind: "azure-cost", state: "unconfigured" });
      expect(providers.slice(0, 6).map((entry) => entry.fetchedAt)).toEqual(
        baseline.map((entry) => entry.fetchedAt),
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  test("a reconnect waiting for its next fetch keeps recent restored readings quiet", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "quota-int-cache-"));
    const serverId = "a".repeat(64);
    const settings = new SettingsService(dir);
    await settings.load();
    const first = new SnapshotService({
      dataDir: dir,
      now: () => NOW,
      bridge: new BridgeService({ serverId, now: () => NOW }),
      settings,
    });
    await first.loadCache();
    const accepted = bridgeProviders();
    await first.acceptBridge(bridgeSnapshotFixture(serverId, null, accepted));
    const cachedAt = accepted[3].fetchedAt;

    const rateLimitMessage = "Tavily rate limited the quota request.";
    const limited = [...accepted];
    limited[4] = {
      ...bridgeProviderFixture(4, "error"),
      error: {
        code: "rate_limited",
        message: rateLimitMessage,
        retryAt: new Date(NOW + BridgeTiming.fetchIntervalMs).toISOString(),
      },
    };
    await first.acceptBridge(bridgeSnapshotFixture(serverId, null, limited));

    let now = NOW + 3 * 60_000;
    const restored = new SnapshotService({
      dataDir: dir,
      now: () => now,
      bridge: new BridgeService({ serverId, now: () => now }),
      settings,
    });
    await restored.loadCache();
    const providers = restored.getSnapshot().providers;
    const codex = providers.find((entry) => entry.connectionId === "bridge-codex")!;
    expect(codex.state).toBe("ok");
    expect(codex.fetchedAt).toBe(cachedAt);
    expect(codex.windows).toHaveLength(1);
    expect(codex.error?.message).toBe(bridgeUnavailableMessage);

    const request = await restored.refreshAll();
    const pending = restored.getSnapshot().providers
      .find((entry) => entry.connectionId === "bridge-codex")!;
    expect(pending.error?.message).toBe(bridgeUnavailableMessage);
    expect(pending.refreshing).toBe(true);

    const waiting = accepted.map((_, index): ProviderSnapshot => ({
      ...bridgeProviderFixture(index, "error"),
      error: { code: "provider_error", message: bridgeWaitingMessage },
    }));
    const result = await restored.acceptBridgeInput(bridgeSnapshotFixture(serverId, request.requestId, waiting));
    expect(result.ok).toBe(true);
    const reconnected = restored.getSnapshot().providers;
    expect(reconnected.find((entry) => entry.connectionId === "bridge-tavily")?.error?.message)
      .toBe(rateLimitMessage);
    const cachedReading = reconnected
      .find((entry) => entry.connectionId === "bridge-codex")!;
    expect(cachedReading).toMatchObject({ state: "ok", fetchedAt: cachedAt, refreshing: false });
    expect(cachedReading.error).toBeUndefined();
    const html = renderProvider(cachedReading, DEFAULT_SELECTION, now);
    expect(html).not.toContain("quota-warning-trigger");
    expect(html).not.toContain("Last sampled");

    now = NOW + BridgeTiming.staleAfterMs;
    const stale = restored.getSnapshot().providers
      .find((entry) => entry.connectionId === "bridge-codex")!;
    expect(stale.fetchedAt).toBe(cachedAt);
    expect(stale.error?.message).toContain("ten minutes old");
    await rm(dir, { recursive: true, force: true });
  });

  test("shows the declared bridge sources and shares pre-data choices", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "quota-int-shared-"));
    const settings = new SettingsService(dir);
    await settings.load();
    const serverId = "9".repeat(64);
    const bridge = new BridgeService({ serverId, now: () => NOW });
    const service = new SnapshotService({
      dataDir: dir,
      now: () => NOW,
      bridge,
      settings,
    });
    await service.loadCache();
    try {
      const before = service.getSnapshot();
      expect(before.providers.map((entry) => entry.connectionId)).toEqual([
        "bridge-openrouter",
        "bridge-opencode-go",
        "bridge-opencode-zen",
        "bridge-codex",
        "bridge-tavily",
        "bridge-exa",
        "bridge-azure-cost",
      ]);
      expect(before.providers.find((entry) => entry.connectionId === "bridge-codex")?.state).toBe(
        "unconfigured",
      );

      const hidden = await settings.patch({
        expectedRevision: 0,
        changes: {
          providers: [
            "bridge-openrouter",
            "bridge-opencode-go",
            "bridge-opencode-zen",
            "bridge-tavily",
            "bridge-exa",
          ],
          windows: { "bridge-openrouter": [] },
        },
      });
      expect(hidden.status).toBe(200);

      const missing = bridgeProviders();
      missing[3] = bridgeProviderFixture(3, "unconfigured");
      await service.acceptBridge(bridgeSnapshotFixture(serverId, null, missing));
      expect(
        service.getSnapshot().providers.find((entry) => entry.connectionId === "bridge-codex")?.state,
      ).toBe("unconfigured");

      await service.acceptBridge(bridgeSnapshotFixture(serverId, null, bridgeProviders()));
      const after = service.getSnapshot();
      expect(after.providers.find((entry) => entry.connectionId === "bridge-codex")?.state).toBe("ok");
      const selection = settings.get().selection;
      expect(selection.providers).not.toContain("bridge-codex");
      expect(selection.windows["bridge-openrouter"]).toEqual([]);
      expect(selection.initializedBridgeWindows).toContain("bridge-openrouter");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
