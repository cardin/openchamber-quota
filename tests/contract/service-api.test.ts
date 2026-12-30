import { describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { readFileSync } from "node:fs";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { SettingsService } from "../../src/service/settings.ts";
import { SnapshotService } from "../../src/service/snapshot.ts";
import { handleRequest } from "../../src/service/routes.ts";
import type { RouteDeps } from "../../src/service/routes.ts";
import { fixtureSnapshot, NOW } from "../fixtures/provider.ts";
import { bridgeProviders } from "../fixtures/bridge.ts";

const schema = (name: string) =>
  addFormats(new Ajv2020({ allErrors: true, strictTypes: false }), ["date-time"]).compile(
    JSON.parse(readFileSync(new URL(`../../docs/contracts/${name}`, import.meta.url), "utf8")),
  );

const contractFixture = () => {
  const fixture = fixtureSnapshot();
  fixture.providers[0].windows[2] = {
    id: "broken",
    label: "Broken",
    error: { code: "bad_response", message: "Usage unavailable." },
  };
  return fixture;
};

const deps = async (): Promise<{
  deps: RouteDeps;
  dir: string;
  refreshed: string[];
  events: string[];
}> => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "quota-routes-"));
  const settings = new SettingsService(dir);
  await settings.load();
  const refreshed: string[] = [];
  const events: string[] = [];
  const snapshot = {
    getSnapshot: contractFixture,
    refreshAll: async () => {
      refreshed.push("all");
      return { requestId: "refresh-test", deadlineAt: NOW + 12_000 };
    },
    bridgeState: async () => ({
      version: 1 as const,
      serverId: "a".repeat(64),
      providers: ["openrouter", "opencode-go", "opencode", "openai", "tavily", "exa", "azure", "azure-allocation"] as const,
      refreshRequested: false,
      requestId: null,
      deadlineAt: null,
      providerMinimums: {
        openrouter: 300_000,
        "opencode-go": 300_000,
        opencode: 300_000,
        openai: 300_000,
        tavily: 300_000,
        exa: 300_000,
        azure: 300_000,
        "azure-allocation": 300_000,
      },
      serverTime: NOW,
    }),
    acceptBridgeInput: async () => ({ ok: true as const, requestId: null }),
  } as unknown as SnapshotService;
  return {
    dir,
    refreshed,
    events,
    deps: {
      snapshot,
      settings,
      token: "token",
      onEvent: (topic) => events.push(topic),
    },
  };
};

const request = (method: string, path: string, body = "", token = "token") => ({
  method,
  path,
  headers: { authorization: `Bearer ${token}` },
  body,
});

describe("service contracts", () => {
  test("rejects an invalid assembled Snapshot without exposing validation details", async () => {
    const { deps: routeDeps, dir } = await deps();
    try {
      const invalid = contractFixture();
      invalid.providers[0].windows[0].resetAt = "2026-02-30T00:00:00Z";
      routeDeps.snapshot.getSnapshot = () => invalid;
      expect(await handleRequest(routeDeps, request("GET", "/snapshot"))).toEqual({
        status: 500,
        body: { error: { code: "provider_error", message: "Internal service error." } },
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  test("sends the validated snapshot even if a refresh changes the provider before serialization", async () => {
    const { deps: routeDeps, dir } = await deps();
    try {
      const fixture = contractFixture();
      routeDeps.snapshot.getSnapshot = () => {
        queueMicrotask(() => { fixture.providers[0].windows[0].resetAt = "not-a-date"; });
        return fixture;
      };
      const result = await handleRequest(routeDeps, request("GET", "/snapshot"));
      expect(result.status).toBe(200);
      expect(schema("quota-snapshot.schema.json")(JSON.parse(JSON.stringify(result.body)))).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  test("snapshot schema accepts a window error and rejects a provider error without an error object", () => {
    const validate = schema("quota-snapshot.schema.json");
    expect(validate(contractFixture())).toBe(true);
    const invalid = contractFixture();
    invalid.providers[1].error = undefined;
    expect(validate(invalid)).toBe(false);
  });

  test("pushes snapshot and settings changes to open frames", async () => {
    const { deps: routeDeps, events, dir } = await deps();
    try {
      await handleRequest(routeDeps, request("POST", "/refresh", JSON.stringify({})));
      expect(events).toEqual(["snapshot"]);

      const patched = await handleRequest(
        routeDeps,
        request("PATCH", "/settings", JSON.stringify({
          expectedRevision: routeDeps.settings.get().revision,
          changes: { resetTime: "absolute" },
        })),
      );
      expect(patched.status).toBe(200);
      expect(events).toEqual(["snapshot", "settings"]);

      // A conflict changes nothing and emits nothing.
      const conflict = await handleRequest(
        routeDeps,
        request("PATCH", "/settings", JSON.stringify({
          expectedRevision: 0,
          changes: { resetTime: "relative" },
        })),
      );
      expect(conflict.status).toBe(409);
      expect(events).toEqual(["snapshot", "settings"]);

      // A bridge reading emits its snapshot; reconcile's first-success
      // settings change also emits settings.
      routeDeps.bridgeToken = "bridge-token";
      routeDeps.snapshot.acceptBridgeInput = async () => {
        await routeDeps.settings.reconcile(bridgeProviders());
        return { ok: true as const, requestId: null };
      };
      const accepted = await handleRequest(
        routeDeps,
        request("POST", "/bridge/snapshot", JSON.stringify({}), "bridge-token"),
      );
      expect(accepted.status).toBe(200);
      expect(events).toEqual(["snapshot", "settings", "snapshot", "settings"]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  test("rejects a wrong service token", async () => {
    const { deps: routeDeps } = await deps();
    const result = await handleRequest(routeDeps, request("GET", "/health", "", "wrong"));
    expect(result.status).toBe(401);
  });

  test("refresh admits one all-provider request and returns its deadline", async () => {
    const { deps: routeDeps, refreshed } = await deps();
    const result = await handleRequest(routeDeps, request("POST", "/refresh", JSON.stringify({})));
    expect(result.status).toBe(202);
    expect(result.body).toEqual({
      accepted: true,
      requestId: "refresh-test",
      deadlineAt: NOW + 12_000,
    });
    expect(refreshed).toEqual(["all"]);
  });

  test("refresh rejects every provider or connection filter", async () => {
    const { deps: routeDeps } = await deps();
    for (const filter of [
      { connectionId: "tavily" },
      { provider: "openrouter" },
      { providerId: "openai" },
      { providers: ["openrouter"] },
      { requestedProviders: ["openrouter"] },
    ]) {
      const result = await handleRequest(routeDeps, request("POST", "/refresh", JSON.stringify(filter)));
      expect(result.status).toBe(400);
      const query = new URLSearchParams(Object.entries(filter).map(([key, value]) => [key, String(value)]));
      expect((await handleRequest(routeDeps, request("POST", `/refresh?${query}`))).status).toBe(400);
    }
  });

  test("bridge routes require the bridge token, and the UI token cannot reach them", async () => {
    const { deps: routeDeps, dir } = await deps();
    routeDeps.bridgeToken = "bridge-token";
    try {
      const ui = await handleRequest(routeDeps, request("GET", "/bridge/state"));
      expect(ui.status).toBe(401);
      const bridgeWrong = await handleRequest(routeDeps, request("GET", "/bridge/state", "", "wrong"));
      expect(bridgeWrong.status).toBe(401);
      const bridge = await handleRequest(routeDeps, request("GET", "/bridge/state", "", "bridge-token"));
      expect(bridge.status).toBe(200);
      const cross = await handleRequest(
        routeDeps,
        request("GET", "/snapshot", "", "bridge-token"),
      );
      expect(cross.status).toBe(401);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  test("does not expose a TLS configuration endpoint", async () => {
    const { deps: routeDeps } = await deps();
    const get = await handleRequest(routeDeps, request("GET", "/config"));
    expect(get.status).toBe(404);
    const put = await handleRequest(
      routeDeps,
      request("PUT", "/config", JSON.stringify({ caBundlePath: "/tmp/ca.pem" })),
    );
    expect(put.status).toBe(404);
  });
});
