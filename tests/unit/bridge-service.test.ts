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
import { LEGACY_BRIDGE_PROVIDER_IDS } from "../../src/core/bridge.ts";
import type { Snapshot } from "../../src/core/types.ts";
import { bridgeWaitingMessage } from "../../src/core/snapshot-merge.ts";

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
  test("old and new bridge versions accept only their exact provider set", async () => {
    const { deps, request, dir } = await setup();
    try {
      const legacyState = await handleRequest(deps, request("GET", "/bridge/state", undefined, "bridge-token"));
      expect(legacyState.body).toMatchObject({ version: 1, providers: [...LEGACY_BRIDGE_PROVIDER_IDS] });
      expect(legacyState.body).not.toHaveProperty("allocationEpoch");
      const currentState = await handleRequest(deps, request("GET", "/bridge/state?version=2", undefined, "bridge-token"));
      expect(currentState.body).toMatchObject({ version: 2, allocationEpoch: null });
      expect((await handleRequest(deps, request("GET", "/bridge/state?version=3", undefined, "bridge-token"))).status).toBe(400);

      const modern = bridgeSnapshotFixture(serverId);
      const { allocationEpoch: _, ...common } = modern;
      const legacy = { ...common, version: 1, providers: modern.providers.slice(0, 6) };
      const post = (body: unknown) => handleRequest(deps, request("POST", "/bridge/snapshot", body));
      expect((await post({ ...legacy, providers: modern.providers })).status).toBe(400);
      expect((await post({ ...modern, providers: legacy.providers })).status).toBe(400);
      expect((await post({ ...legacy, providers: [...legacy.providers.slice(0, 5), modern.providers[6]] })).status).toBe(400);
      expect((await post(modern)).status).toBe(200);
      expect((await post(legacy)).status).toBe(200);
      expect(deps.snapshot.getSnapshot().providers[0].state).toBe("ok");
      expect(deps.snapshot.getSnapshot().providers[6].state).toBe("unconfigured");
      expect(deps.snapshot.bridgeProviders()[6].windows).toHaveLength(1);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  test("scope changes clear cached ARM data before fetch, without changing passive or other providers", async () => {
    const { deps, request, dir, advance } = await setup();
    const epochA = "00000000-0000-4000-8000-000000000001";
    const epochB = "00000000-0000-4000-8000-000000000002";
    const setScope = (previous: string | null, epoch: string | null, token = "bridge-token") =>
      handleRequest(deps, request("POST", "/bridge/allocation-scope", { previous, epoch }, token));
    const post = (epoch: string) =>
      handleRequest(deps, request("POST", "/bridge/snapshot", bridgeSnapshotFixture(serverId, null, bridgeProviders(), epoch)));
    const projected = () => deps.snapshot.getSnapshot().providers;
    try {
      expect((await setScope(null, epochA, "ui")).status).toBe(401);
      expect((await setScope(null, epochA)).status).toBe(200);
      expect((await post(epochA)).status).toBe(200);
      expect(projected()[7].caps).toHaveLength(1);

      expect((await setScope(null, epochA)).status).toBe(200);
      expect(projected()[7].caps).toHaveLength(1);
      expect((await setScope(epochA, epochB)).status).toBe(200);
      expect(projected()[7].caps).toEqual([]);
      expect(projected()[6].windows).toHaveLength(1);
      expect(projected()[0].windows).toHaveLength(1);
      expect((await setScope(null, epochA)).status).toBe(409);
      expect((await post(epochA)).status).toBe(409);
      expect(projected()[7].caps).toEqual([]);

      const waiting = bridgeProviders();
      waiting[7] = { ...bridgeProviderFixture(7, "error"),
        error: { code: "provider_error", message: bridgeWaitingMessage } };
      expect((await handleRequest(deps, request("POST", "/bridge/snapshot",
        bridgeSnapshotFixture(serverId, null, waiting, epochB)))).status).toBe(200);
      expect(projected()[7].caps).toEqual([]);
      advance(1000);
      expect((await post(epochB)).status).toBe(200);
      const restored = new SnapshotService({ dataDir: dir, now: () => NOW + 1000 });
      await restored.loadCache();
      expect((await restored.bridgeState()).allocationEpoch).toBe(epochB);
      expect(restored.getSnapshot().providers[7].caps).toHaveLength(1);
      expect((await setScope(epochB, null)).status).toBe(200);
      expect(projected()[7].caps).toEqual([]);
      expect(JSON.stringify(deps.snapshot.getSnapshot())).not.toContain(epochB);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  test("manual refresh never projects passive Azure as refreshing", async () => {
    const { deps, request, dir } = await setup();
    try {
      expect((await handleRequest(deps, request("POST", "/bridge/snapshot", bridgeSnapshotFixture(serverId)))).status).toBe(200);
      await handleRequest(deps, request("POST", "/refresh", {}));
      const ui = await handleRequest(deps, request("GET", "/snapshot"));
      const entries = (ui.body as Snapshot).providers;
      expect(entries[0].refreshing).toBe(true);
      expect(entries[6]).toMatchObject({ kind: "azure-foundry", state: "ok", refreshing: false });
      expect(deps.snapshot.bridgeProviders()[6].refreshing).toBe(false);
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

  test("declares all eight bridge entries and no /quota route exists", async () => {
    const { deps, request, dir } = await setup();
    try {
      const state = await handleRequest(deps, request("GET", "/bridge/state?version=2", undefined, "bridge-token"));
      expect((state.body as { providers: string[] }).providers).toEqual([
        "openrouter",
        "opencode-go",
        "opencode",
        "openai",
        "tavily",
        "exa",
        "azure",
        "azure-allocation",
      ]);
      expect((await handleRequest(deps, request("GET", "/quota"))).status).toBe(404);
      expect((await handleRequest(deps, request("GET", "/bridge/quota", undefined, "bridge-token"))).status).toBe(404);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
