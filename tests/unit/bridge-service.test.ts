import { describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { BridgeService } from "../../src/service/bridge.ts";
import { SettingsService } from "../../src/service/settings.ts";
import { SnapshotService } from "../../src/service/snapshot.ts";
import { handleRequest } from "../../src/service/routes.ts";
import type { RouteDeps, RouteRequest } from "../../src/service/routes.ts";
import { bridgeProviderFixture, bridgeProviders, bridgeSnapshotFixture } from "../fixtures/bridge.ts";
import { NOW } from "../fixtures/provider.ts";
import {
  AZURE_COST_FETCH_INTERVAL_MS, AZURE_COST_STALE_AFTER_MS, BRIDGE_PROVIDER_IDS,
  LEGACY_BRIDGE_PROVIDER_IDS, LEGACY_PROTOCOL2_PROVIDER_IDS,
} from "../../src/core/bridge.ts";
import type { Snapshot } from "../../src/core/types.ts";
import { bridgeUnavailableMessage, bridgeWaitingMessage } from "../../src/core/snapshot-merge.ts";

const serverId = "b".repeat(64);

const setup = async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "quota-bridge-"));
  let now = NOW;
  const settings = new SettingsService(dir);
  await settings.load();
  const bridge = new BridgeService({ serverId, now: () => now });
  const snapshot = new SnapshotService({
    dataDir: dir,
    now: () => now,
    bridge,
    settings,
  });
  await snapshot.loadCache();
  const deps: RouteDeps = {
    snapshot,
    settings,
    token: "ui",
    bridgeToken: "bridge-token",
  };
  return {
    dir,
    deps,
    advance: (ms: number) => {
      now += ms;
    },
    request: (
      method: string,
      route: string,
      body: unknown = undefined,
      token = method === "POST" && route === "/bridge/snapshot" ? "bridge-token" : "ui",
    ): RouteRequest => ({
      method,
      path: route,
      headers: { authorization: `Bearer ${token}` },
      body: body === undefined ? "" : JSON.stringify(body),
    }),
  };
};

describe("bridge service", () => {
  test("v1, legacy v2 and current v3 accept only their exact provider sets", async () => {
    const { deps, request, dir } = await setup();
    try {
      const v1 = await handleRequest(deps, request("GET", "/bridge/state", undefined, "bridge-token"));
      expect(v1.body).toMatchObject({ version: 1, providers: [...LEGACY_BRIDGE_PROVIDER_IDS] });
      expect(v1.body).not.toHaveProperty("allocationEpoch");
      const v2 = await handleRequest(deps, request("GET", "/bridge/state?version=2", undefined, "bridge-token"));
      expect(v2.body).toMatchObject({ version: 2, providers: [...LEGACY_PROTOCOL2_PROVIDER_IDS], allocationEpoch: null });
      const v3 = await handleRequest(deps, request("GET", "/bridge/state?version=3", undefined, "bridge-token"));
      expect(v3.body).toMatchObject({
        version: 3,
        providers: [...BRIDGE_PROVIDER_IDS],
        allocationEpoch: null,
        providerMinimums: {
          openrouter: 300_000,
          "azure-cost": AZURE_COST_FETCH_INTERVAL_MS,
        },
      });
      expect((await handleRequest(deps, request("GET", "/bridge/state?version=4", undefined, "bridge-token"))).status).toBe(400);

      const modern = bridgeSnapshotFixture(serverId);
      const legacySix = {
        version: 1, serverId, requestId: null,
        generatedAt: new Date(NOW).toISOString(),
        providers: modern.providers.slice(0, 6),
      };
      const legacyV2 = {
        version: 2, serverId, requestId: null, allocationEpoch: null,
        generatedAt: new Date(NOW).toISOString(),
        providers: [
          ...modern.providers.slice(0, 6),
          { connectionId: "bridge-azure-foundry", kind: "azure-foundry", label: "Azure Foundry · rate limits",
            state: "unconfigured", windows: [], caps: [], balances: [], refreshing: false,
            error: { code: "not_configured", message: "Sign in to Azure Foundry · rate limits in OpenCode, then refresh." } },
          { connectionId: "bridge-azure-allocation", kind: "azure-allocation", label: "Azure Foundry · allocation",
            state: "error", windows: [], caps: [], balances: [], refreshing: false,
            error: { code: "auth", message: "Azure CLI sign-in expired." } },
        ],
      };
      const post = (body: unknown) => handleRequest(deps, request("POST", "/bridge/snapshot", body));
      expect((await post({ ...legacySix, providers: modern.providers.slice(0, 6) })).status).toBe(200);
      expect((await post({ ...legacyV2, providers: modern.providers })).status).toBe(400);
      expect((await post({ ...modern, providers: legacySix.providers })).status).toBe(400);
      expect((await post({ ...legacyV2, providers: legacyV2.providers.slice(0, 6) })).status).toBe(400);
      expect((await post(legacyV2)).status).toBe(200);
      expect(deps.snapshot.getSnapshot().providers[0].state).toBe("ok");
      expect(deps.snapshot.getSnapshot().providers).toHaveLength(7);
      expect(deps.snapshot.getSnapshot().providers[6].state).toBe("unconfigured");
      expect(JSON.stringify(deps.snapshot.getSnapshot())).not.toContain("azure-foundry");
      expect(JSON.stringify(deps.snapshot.getSnapshot())).not.toContain("azure-allocation");
      expect((await post(modern)).status).toBe(200);
      expect(deps.snapshot.getSnapshot().providers[0].state).toBe("ok");
      expect(deps.snapshot.getSnapshot().providers).toHaveLength(7);
      expect(deps.snapshot.getSnapshot().providers[6].state).toBe("unconfigured");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  test("Azure cost scope changes clear cached cost data and stale publications", async () => {
    const { deps, request, dir, advance } = await setup();
    const epochA = "00000000-0000-4000-8000-000000000001";
    const epochB = "00000000-0000-4000-8000-000000000002";
    const setScope = (previous: string | null, epoch: string | null, token = "bridge-token") =>
      handleRequest(deps, request("POST", "/bridge/azure-scope", { previous, epoch }, token));
    const post = (epoch: string) =>
      handleRequest(deps, request("POST", "/bridge/snapshot", bridgeSnapshotFixture(serverId, null, bridgeProviders(), epoch)));
    const projected = () => deps.snapshot.getSnapshot().providers;
    try {
      expect((await setScope(null, epochA, "ui")).status).toBe(401);
      expect((await setScope(null, epochA)).status).toBe(200);
      expect((await post(epochA)).status).toBe(200);
      expect(projected()[6].windows).toHaveLength(1);
      expect(projected()[6].note).toBe("Azure cost data can lag by 12–24 hours. Recent spending may be missing.");

      expect((await setScope(null, epochA)).status).toBe(200);
      expect(projected()[6].windows).toHaveLength(1);
      expect((await setScope(epochA, epochB)).status).toBe(200);
      expect(projected()[6].windows).toEqual([]);
      expect(projected()[0].windows).toHaveLength(1);
      expect((await setScope(null, epochA)).status).toBe(409);
      expect((await post(epochA)).status).toBe(409);
      expect(projected()[6].windows).toEqual([]);

      const waiting = bridgeProviders();
      waiting[6] = { ...bridgeProviderFixture(6, "error"),
        error: { code: "provider_error", message: bridgeWaitingMessage } };
      expect((await handleRequest(deps, request("POST", "/bridge/snapshot",
        bridgeSnapshotFixture(serverId, null, waiting, epochB)))).status).toBe(200);
      expect(projected()[6].windows).toEqual([]);
      advance(1000);
      expect((await post(epochB)).status).toBe(200);
      const restored = new SnapshotService({ dataDir: dir, now: () => NOW + 1000 });
      await restored.loadCache();
      expect((await restored.bridgeState()).allocationEpoch).toBe(epochB);
      expect(restored.getSnapshot().providers[6].windows).toHaveLength(1);
      expect((await setScope(epochB, null)).status).toBe(200);
      expect(projected()[6].windows).toEqual([]);
      expect(JSON.stringify(deps.snapshot.getSnapshot())).not.toContain(epochB);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  test("manual refresh marks the polled Azure cost row refreshing like other providers", async () => {
    const { deps, request, dir } = await setup();
    const epoch = "00000000-0000-4000-8000-000000000001";
    try {
      expect((await handleRequest(deps, request("POST", "/bridge/azure-scope", { previous: null, epoch }, "bridge-token"))).status).toBe(200);
      expect((await handleRequest(deps, request("POST", "/bridge/snapshot",
        bridgeSnapshotFixture(serverId, null, bridgeProviders(), epoch)))).status).toBe(200);
      await handleRequest(deps, request("POST", "/refresh", {}));
      const ui = await handleRequest(deps, request("GET", "/snapshot"));
      const entries = (ui.body as Snapshot).providers;
      expect(entries[0].refreshing).toBe(true);
      expect(entries[6]).toMatchObject({ kind: "azure-cost", state: "ok", refreshing: true });
      expect(deps.snapshot.bridgeProviders()[6].refreshing).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  test("two UI refreshes join one admitted request", async () => {
    const { deps, request, dir } = await setup();
    try {
      const first = await handleRequest(deps, request("POST", "/refresh", {}));
      const second = await handleRequest(deps, request("POST", "/refresh", {}));
      expect(first.status).toBe(202);
      expect(second.status).toBe(202);
      const firstBody = first.body as { requestId: string; deadlineAt: number };
      const secondBody = second.body as { requestId: string; deadlineAt: number };
      expect(secondBody.requestId).toBe(firstBody.requestId);
      expect(secondBody.deadlineAt).toBe(firstBody.deadlineAt);
      const state = await handleRequest(deps, request("GET", "/bridge/state", undefined, "bridge-token"));
      expect(state.body).toMatchObject({
        refreshRequested: true,
        requestId: firstBody.requestId,
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  test("a complete cached result acknowledges the request", async () => {
    const { deps, request, dir } = await setup();
    try {
      const admitted = (await handleRequest(deps, request("POST", "/refresh", {}))).body as {
        requestId: string;
      };
      const cached = bridgeProviders().map((provider) => ({
        ...provider,
        fetchedAt: new Date(NOW - 60_000).toISOString(),
      }));
      const result = await handleRequest(
        deps,
        request(
          "POST",
          "/bridge/snapshot",
          bridgeSnapshotFixture(serverId, admitted.requestId, cached),
        ),
      );
      expect(result.status).toBe(200);
      expect(result.body).toEqual({ accepted: true, requestId: admitted.requestId });
      const state = await handleRequest(deps, request("GET", "/bridge/state", undefined, "bridge-token"));
      expect(state.body).toMatchObject({ refreshRequested: false, requestId: null });
      const snapshot = await handleRequest(deps, request("GET", "/snapshot"));
      const providers = (snapshot.body as { providers: Array<{ connectionId: string; fetchedAt?: string }> })
        .providers;
      expect(providers.find((entry) => entry.connectionId === "bridge-codex")?.fetchedAt).toBe(
        cached[3].fetchedAt,
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  test("missing, duplicate and secret-bearing results are rejected without mutation", async () => {
    const { deps, request, dir } = await setup();
    try {
      const before = await handleRequest(deps, request("GET", "/snapshot"));
      const beforeProviders = (before.body as { providers: Array<Record<string, unknown>> }).providers;
      const admitted = (await handleRequest(deps, request("POST", "/refresh", {}))).body as {
        requestId: string;
      };

      const missing = bridgeSnapshotFixture(serverId, admitted.requestId, bridgeProviders().slice(0, 3));
      expect(
        (await handleRequest(deps, request("POST", "/bridge/snapshot", missing))).status,
      ).toBe(400);

      const duplicated = bridgeProviders();
      duplicated[1] = bridgeProviderFixture(0);
      expect(
        (
          await handleRequest(
            deps,
            request("POST", "/bridge/snapshot", bridgeSnapshotFixture(serverId, admitted.requestId, duplicated)),
          )
        ).status,
      ).toBe(400);

      const forbidden = bridgeProviders() as unknown as Array<Record<string, unknown>>;
      forbidden[0] = { ...forbidden[0], secret: "sentinel-secret" };
      expect(
        (
          await handleRequest(
            deps,
            request("POST", "/bridge/snapshot", bridgeSnapshotFixture(serverId, admitted.requestId, forbidden as never)),
          )
        ).status,
      ).toBe(400);

      const after = await handleRequest(deps, request("GET", "/snapshot"));
      const afterProviders = (after.body as { providers: Array<Record<string, unknown>> }).providers;
      for (const row of bridgeProviders()) {
        const oldEntry = beforeProviders.find((entry) => entry.connectionId === row.connectionId)!;
        const newEntry = afterProviders.find((entry) => entry.connectionId === row.connectionId)!;
        expect({ ...newEntry, refreshing: false }).toEqual({ ...oldEntry, refreshing: false });
      }
      const state = await handleRequest(deps, request("GET", "/bridge/state", undefined, "bridge-token"));
      expect(state.body).toMatchObject({ refreshRequested: true, requestId: admitted.requestId });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  test("an obsolete request id cannot clear a newer request", async () => {
    const { deps, request, advance, dir } = await setup();
    try {
      const old = (await handleRequest(deps, request("POST", "/refresh", {}))).body as {
        requestId: string;
      };
      advance(13_000);
      const current = (await handleRequest(deps, request("POST", "/refresh", {}))).body as {
        requestId: string;
      };
      expect(current.requestId).not.toBe(old.requestId);

      const late = await handleRequest(
        deps,
        request("POST", "/bridge/snapshot", bridgeSnapshotFixture(serverId, old.requestId)),
      );
      expect(late.status).toBe(409);
      const state = await handleRequest(deps, request("GET", "/bridge/state", undefined, "bridge-token"));
      expect(state.body).toMatchObject({ refreshRequested: true, requestId: current.requestId });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  test("a late publication also expires the request and marks the last sample historical", async () => {
    const { deps, request, advance, dir } = await setup();
    try {
      await handleRequest(deps, request("POST", "/bridge/snapshot", bridgeSnapshotFixture(serverId)));
      const admitted = await handleRequest(deps, request("POST", "/refresh", {}));
      const { requestId } = admitted.body as { requestId: string };
      advance(13_000);
      const late = await handleRequest(deps, request("POST", "/bridge/snapshot", bridgeSnapshotFixture(serverId, requestId)));
      expect(late.status).toBe(409);
      expect(deps.snapshot.getSnapshot().providers[0].error?.message).toContain("unavailable");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  test("a timeout keeps the last sample and its fetchedAt", async () => {
    const { deps, request, advance, dir } = await setup();
    try {
      const first = await handleRequest(
        deps,
        request("POST", "/bridge/snapshot", bridgeSnapshotFixture(serverId, null)),
      );
      expect(first.status).toBe(200);
      const before = await handleRequest(deps, request("GET", "/snapshot"));
      const beforeProviders = (before.body as { providers: Array<Record<string, unknown>> }).providers;

      await handleRequest(deps, request("POST", "/refresh", {}));
      advance(13_000);
      const state = await handleRequest(deps, request("GET", "/bridge/state", undefined, "bridge-token"));
      expect(state.body).toMatchObject({ refreshRequested: false, requestId: null });

      const after = await handleRequest(deps, request("GET", "/snapshot"));
      const afterProviders = (after.body as { providers: Array<Record<string, unknown>> }).providers;
      for (const row of bridgeProviders()) {
        const oldEntry = beforeProviders.find((entry) => entry.connectionId === row.connectionId)!;
        const newEntry = afterProviders.find((entry) => entry.connectionId === row.connectionId)!;
        expect(newEntry.fetchedAt).toBe(oldEntry.fetchedAt);
        expect(newEntry.windows).toEqual(oldEntry.windows);
        if (oldEntry.state === "unconfigured") expect(newEntry.state).toBe("unconfigured");
        else expect((newEntry.error as { message: string }).message).toContain("unavailable");
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  test("provider-aware staleness keeps Azure cost fresh through five hours and other providers at ten minutes", async () => {
    const { deps, request, advance, dir } = await setup();
    const epoch = "00000000-0000-4000-8000-000000000001";
    try {
      expect((await handleRequest(
        deps,
        request("POST", "/bridge/azure-scope", { previous: null, epoch }, "bridge-token"),
      )).status).toBe(200);
      const providers = bridgeProviders();
      expect((await handleRequest(
        deps,
        request("POST", "/bridge/snapshot", bridgeSnapshotFixture(serverId, null, providers, epoch)),
      )).status).toBe(200);

      const at = (elapsed: number) => {
        advance(elapsed);
        const snapshot = deps.snapshot.getSnapshot();
        return {
          azure: snapshot.providers.find((entry) => entry.kind === "azure-cost")!,
          codex: snapshot.providers.find((entry) => entry.connectionId === "bridge-codex")!,
        };
      };

      let state = at(11 * 60_000);
      expect(state.azure).toMatchObject({ state: "ok", fetchedAt: providers[6].fetchedAt });
      expect(state.azure.error).toBeUndefined();
      expect(state.codex.error?.message).toBe("The last reading is more than ten minutes old.");

      state = at(9 * 60_000);
      expect(state.azure.error).toBeUndefined();

      state = at(2 * 60 * 60_000 - 20 * 60_000);
      expect(state.azure.error).toBeUndefined();
      expect(state.azure.fetchedAt).toBe(providers[6].fetchedAt);

      state = at(AZURE_COST_STALE_AFTER_MS - 2 * 60 * 60_000);
      expect(state.azure).toMatchObject({ state: "ok", fetchedAt: providers[6].fetchedAt });
      expect(state.azure.error?.message).toBe("The last reading is more than five hours old.");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  test("an expired refresh still marks cached Azure cost unavailable and historical", async () => {
    const { deps, request, advance, dir } = await setup();
    const epoch = "00000000-0000-4000-8000-000000000002";
    try {
      expect((await handleRequest(
        deps,
        request("POST", "/bridge/azure-scope", { previous: null, epoch }, "bridge-token"),
      )).status).toBe(200);
      const providers = bridgeProviders();
      await handleRequest(
        deps,
        request("POST", "/bridge/snapshot", bridgeSnapshotFixture(serverId, null, providers, epoch)),
      );
      advance(2 * 60 * 60_000);
      await deps.snapshot.refreshAll();
      advance(13_000);
      const azure = deps.snapshot.getSnapshot().providers
        .find((entry) => entry.kind === "azure-cost")!;
      expect(azure).toMatchObject({ state: "ok", fetchedAt: providers[6].fetchedAt });
      expect(azure.error?.message).toBe(bridgeUnavailableMessage);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  test("two UI clients read the same cached snapshot", async () => {
    const { deps, request, dir } = await setup();
    try {
      const accepted = await handleRequest(
        deps,
        request("POST", "/bridge/snapshot", bridgeSnapshotFixture(serverId, null)),
      );
      expect(accepted.status).toBe(200);
      const first = await handleRequest(deps, request("GET", "/snapshot"));
      const second = await handleRequest(deps, request("GET", "/snapshot"));
      expect(second.body).toEqual(first.body);
      const firstProviders = (first.body as { providers: Array<{ connectionId: string; fetchedAt?: string }> })
        .providers;
      const secondProviders = (second.body as { providers: Array<{ connectionId: string; fetchedAt?: string }> })
        .providers;
      expect(secondProviders.find((entry) => entry.connectionId === "bridge-codex")?.fetchedAt).toBe(
        firstProviders.find((entry) => entry.connectionId === "bridge-codex")?.fetchedAt,
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  test("declares seven current bridge entries and no /quota route exists", async () => {
    const { deps, request, dir } = await setup();
    try {
      const state = await handleRequest(deps, request("GET", "/bridge/state?version=3", undefined, "bridge-token"));
      expect((state.body as { providers: string[] }).providers).toEqual([
        "openrouter",
        "opencode-go",
        "opencode",
        "openai",
        "tavily",
        "exa",
        "azure-cost",
      ]);
      expect((await handleRequest(deps, request("GET", "/quota"))).status).toBe(404);
      expect((await handleRequest(deps, request("GET", "/bridge/quota", undefined, "bridge-token"))).status).toBe(404);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
