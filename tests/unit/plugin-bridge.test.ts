import { describe, expect, jest, test } from "bun:test";
import { BridgeLoop } from "../../src/opencode-plugin/index.ts";
import type { LoopDeps } from "../../src/opencode-plugin/index.ts";
import type { CredentialOutcome } from "../../src/opencode-plugin/credentials.ts";
import { PluginScheduler } from "../../src/opencode-plugin/scheduler.ts";
import { BridgeService } from "../../src/service/bridge.ts";
import {
  AZURE_ALLOCATION, AZURE_OBSERVATION, BRIDGE_PROVIDER_IDS, BRIDGE_PROVIDERS, LEGACY_BRIDGE_PROVIDER_IDS,
  bridgeMinimums, bridgeRowsForIntegration,
} from "../../src/core/bridge.ts";
import type { BridgeDescriptor, BridgeState, ProviderSnapshot } from "../../src/core/types.ts";
import { NOW, RESET } from "../fixtures/provider.ts";
import { bridgeProviderFixture } from "../fixtures/bridge.ts";

const serverId = "e".repeat(64);
const descriptor: BridgeDescriptor = {
  version: 1,
  serverId,
  port: 9,
  token: "f".repeat(64),
  providers: [...LEGACY_BRIDGE_PROVIDER_IDS],
  protocol: 2,
  createdAt: new Date(NOW).toISOString(),
};

const state = (requestId: string | null = null): BridgeState => ({
  version: 2,
  serverId,
  providers: [...BRIDGE_PROVIDER_IDS],
  refreshRequested: requestId !== null,
  requestId,
  deadlineAt: requestId ? NOW + 12_000 : null,
  providerMinimums: bridgeMinimums(),
  allocationEpoch: null,
  serverTime: NOW,
});

const outcomes = (id: string): CredentialOutcome => {
  const row = BRIDGE_PROVIDERS.find((entry) => entry.id === id)!;
  return {
    ok: true,
    credentialType: row.kind === "codex" || row.kind === "opencode-zen" ? "oauth" : "api",
    connection: {
      id: row.connectionId,
      kind: row.kind,
      label: row.label,
      createdAt: new Date(NOW).toISOString(),
      secret:
        row.kind === "codex" || row.kind === "opencode-zen"
          ? { accessToken: "token", ...(row.kind === "codex" ? { accountId: "acct" } : {}) }
          : { apiKey: "key" },
    },
  };
};

const payloadFor = (url: string): unknown => {
  if (url.includes("openrouter")) {
    return { data: { limit: 100, limit_remaining: 40, limit_reset: "monthly" } };
  }
  if (url.includes("/console/api/go/status")) {
    return {
      product: "go",
      access: {
        meters: {
          fiveHour: { usedMicroCents: 10, limitMicroCents: 100, resetsAt: RESET },
          week: { usedMicroCents: 20, limitMicroCents: 100, resetsAt: RESET },
          month: { usedMicroCents: 30, limitMicroCents: 100, resetsAt: RESET },
        },
      },
    };
  }
  if (url.includes("/usage/models")) return { requests: 12 };
  if (url.includes("/budgets/")) return [];
  if (url.includes("api.tavily.com")) {
    return { account: { plan_usage: 20, plan_limit: 100 } };
  }
  if (url.includes("admin-api.exa.ai")) {
    return { credits_usd: 42.5, expiring_credits: [] };
  }
  return {
    rate_limit: {
      primary_window: { used_percent: 20, limit_window_seconds: 18_000, reset_at: RESET },
    },
  };
};

const setup = (
  lookup: (id: string) => Promise<CredentialOutcome> = async (id) => outcomes(id),
  ownsLock?: () => Promise<boolean>,
  overrides: Partial<LoopDeps> = {},
) => {
  let now = NOW;
  let currentState = state();
  const posts: Array<{ requestId: string | null; providers: unknown[] }> = [];
  const fetches: string[] = [];
  let gate: Promise<void> | null = null;
  let discoverCalls = 0;
  let credentialCalls = 0;
  let missing = false;
  let observation: ProviderSnapshot | undefined;
  const scheduler = new PluginScheduler();
  const loop = new BridgeLoop({
    now: () => now,
    discover: async () => {
      discoverCalls += 1;
      return missing
        ? { kind: "missing" as const }
        : { kind: "bound" as const, descriptor, state: currentState };
    },
    fetchState: async () => currentState,
    post: async (_descriptor, snapshot) => {
      posts.push({
        requestId: snapshot.requestId,
        providers: snapshot.providers,
      });
      return "accepted";
    },
    credentials: async (id) => {
      credentialCalls += 1;
      return lookup(id);
    },
    azureObservation: () => observation,
    transport: async (url) => {
      fetches.push(url);
      if (gate) await gate;
      return { status: 200, body: payloadFor(url) };
    },
    loadSchedules: async () => undefined,
    saveSchedules: async () => undefined,
    scheduler,
    ownsLock,
    pollMs: 1_000,
    intervalMs: 300_000,
    ...overrides,
  });
  return {
    loop,
    posts,
    fetches,
    scheduler,
    advance: (ms: number) => {
      now += ms;
    },
    discoverCount: () => discoverCalls,
    credentialCount: () => credentialCalls,
    setState: (next: BridgeState) => {
      currentState = next;
    },
    setMissing: (next: boolean) => {
      missing = next;
    },
    setGate: (next: Promise<void> | null) => {
      gate = next;
    },
    setObservation: (next: ProviderSnapshot) => {
      observation = next;
    },
  };
};

describe("plugin bridge loop", () => {
  test("the new plugin uses the old six-provider state without starting Azure work", async () => {
    const legacyDescriptor = { ...descriptor, protocol: undefined };
    const { allocationEpoch: _, ...common } = state();
    const legacyState: BridgeState = {
      ...common, version: 1, providers: [...LEGACY_BRIDGE_PROVIDER_IDS], providerMinimums: bridgeMinimums(1),
    };
    const register = jest.fn(async () => true);
    const allocation = jest.fn(async () => bridgeProviderFixture(7));
    const { loop, credentialCount } = setup(undefined, undefined, {
      discover: async () => ({ kind: "bound", descriptor: legacyDescriptor, state: legacyState }),
      registerAllocation: register,
      azureAllocation: allocation,
      post: async (_descriptor, snapshot) => {
        expect(snapshot.version).toBe(1);
        expect(snapshot.providers).toHaveLength(6);
        expect(snapshot).not.toHaveProperty("allocationEpoch");
        return "accepted";
      },
    });
    try {
      await loop.tick();
      const result = await loop.trigger(null);
      expect(result?.providers).toHaveLength(6);
      expect(credentialCount()).toBe(6);
      expect(register).not.toHaveBeenCalled();
      expect(allocation).not.toHaveBeenCalled();
    } finally {
      loop.stop();
    }
  });

  test("a changed scope clears the old service scope, saves the new epoch before registration", async () => {
    const oldEpoch = "00000000-0000-4000-8000-000000000001";
    const allocate = jest.fn(async () => bridgeProviderFixture(7));
    let serviceEpoch: string | null = oldEpoch;
    const actions: string[] = [];
    const { loop, advance } = setup(undefined, undefined, {
      allocationFingerprint: "new-local-scope",
      discover: async () => ({ kind: "bound", descriptor, state: { ...state(), allocationEpoch: serviceEpoch } }),
      loadSchedules: async () => ({
        version: 1,
        allocation: { fingerprint: "old-local-scope", epoch: oldEpoch },
        providers: { "azure-allocation": {
          lastAttemptAt: NOW - 1000, nextAllowedAt: NOW + 900_000, failures: 4, retryAt: null,
        } },
      }),
      saveSchedules: async (scheduled) => {
        expect(serviceEpoch).toBeNull();
        expect(scheduled.allocation?.epoch).toBeString();
        expect(scheduled.allocation?.epoch).not.toBe(oldEpoch);
        actions.push("saved");
      },
      registerAllocation: async (_descriptor, previous, epoch) => {
        expect(previous).toBe(serviceEpoch);
        serviceEpoch = epoch;
        actions.push(epoch === null ? "cleared" : "scope");
        return true;
      },
      azureAllocation: allocate,
      post: async (_descriptor, result) => {
        expect(result.allocationEpoch).not.toBe(oldEpoch);
        expect(result.allocationEpoch).toBe(serviceEpoch);
        actions.push("snapshot");
        return "accepted";
      },
    });
    try {
      await loop.tick();
      await loop.trigger(null);
      expect(actions.slice(0, 3)).toEqual(["cleared", "saved", "scope"]);
      expect(serviceEpoch).not.toBe(oldEpoch);
      expect(allocate).not.toHaveBeenCalled();
      advance(29_000);
      await loop.trigger(null);
      expect(allocate).toHaveBeenCalledTimes(1);
    } finally {
      loop.stop();
    }
  });

  test("failed epoch saves stay unready, clear stale scope once, retry without ARM calls, and survive restart", async () => {
    const oldEpoch = "00000000-0000-4000-8000-000000000001";
    const fingerprint = "durable-local-scope";
    let serviceEpoch: string | null = oldEpoch;
    let persisted: { fingerprint: string; epoch: string } | undefined = {
      fingerprint: "previous-scope", epoch: oldEpoch,
    };
    let failSave = true;
    let allocationSaveAttempts = 0;
    const registrations: Array<[string | null, string | null]> = [];
    const snapshots: Array<string | null> = [];
    const allocate = jest.fn(async () => bridgeProviderFixture(7));
    const warnings: unknown[][] = [];
    const originalWarn = console.warn;
    console.warn = (...args: unknown[]) => { warnings.push(args); };
    const deps = () => ({
      allocationFingerprint: fingerprint,
      discover: async () => ({
        kind: "bound" as const, descriptor, state: { ...state(), allocationEpoch: serviceEpoch },
      }),
      loadSchedules: async () => ({
        version: 1 as const,
        providers: { "azure-allocation": {
          lastAttemptAt: NOW - 1000, nextAllowedAt: NOW + 300_000, failures: 1, retryAt: null,
        } },
        ...(persisted ? { allocation: { ...persisted } } : {}),
      }),
      saveSchedules: async (scheduled: { allocation?: { fingerprint: string; epoch: string } }) => {
        if (scheduled.allocation?.epoch !== persisted?.epoch ||
            scheduled.allocation?.fingerprint !== persisted?.fingerprint) {
          allocationSaveAttempts++;
          if (failSave) throw Object.assign(new Error("disk full"), { code: "ENOSPC" });
          persisted = scheduled.allocation ? { ...scheduled.allocation } : undefined;
        }
      },
      registerAllocation: async (_descriptor: typeof descriptor, previous: string | null, epoch: string | null) => {
        expect(previous).toBe(serviceEpoch);
        registrations.push([previous, epoch]);
        serviceEpoch = epoch;
        return true;
      },
      azureAllocation: allocate,
      post: async (_descriptor: typeof descriptor, snapshot: { allocationEpoch?: string | null }) => {
        snapshots.push(snapshot.allocationEpoch ?? null);
        return "accepted" as const;
      },
    });
    let loop = setup(undefined, undefined, deps());
    try {
      await loop.loop.tick();
      expect(registrations).toEqual([[oldEpoch, null]]);
      expect(serviceEpoch).toBeNull();
      expect(persisted?.epoch).toBe(oldEpoch);
      expect(allocationSaveAttempts).toBe(1);
      expect(snapshots).toEqual([]);
      expect(allocate).not.toHaveBeenCalled();
      expect(await loop.loop.trigger(null)).toBeNull();
      expect(warnings).toHaveLength(1);
      expect(String(warnings[0]?.[0])).toContain("(ENOSPC)");

      // Persistent failure: each eligible discovery retries the save, but no
      // unregistered epoch is exposed and the warning does not repeat.
      loop.advance(1_000);
      await loop.loop.tick();
      expect(registrations).toEqual([[oldEpoch, null]]);
      expect(allocationSaveAttempts).toBe(2);
      expect(serviceEpoch).toBeNull();
      expect(snapshots).toEqual([]);
      expect(allocate).not.toHaveBeenCalled();
      expect(warnings).toHaveLength(1);

      // Transient recovery: persist once, then register exactly that epoch.
      failSave = false;
      loop.advance(1_000);
      await loop.loop.tick();
      expect(persisted?.fingerprint).toBe(fingerprint);
      expect(persisted?.epoch).toBeString();
      expect(serviceEpoch).toBe(persisted?.epoch);
      expect(registrations).toEqual([[oldEpoch, null], [null, persisted!.epoch]]);
      await loop.loop.trigger(null);
      expect(snapshots.at(-1)).toBe(persisted!.epoch);
      expect(allocate).not.toHaveBeenCalled();
      const savesAfterRecovery = allocationSaveAttempts;
      loop.loop.stop();

      // Restart with the durable marker and matching service epoch: the same
      // scope is reused without a new registration or invalidation.
      loop = setup(undefined, undefined, deps());
      await loop.loop.tick();
      await loop.loop.trigger(null);
      expect(allocationSaveAttempts).toBe(savesAfterRecovery);
      expect(registrations).toEqual([[oldEpoch, null], [null, persisted!.epoch]]);
      expect(snapshots.at(-1)).toBe(persisted!.epoch);
      expect(serviceEpoch).toBe(persisted?.epoch);
      expect(allocate).not.toHaveBeenCalled();
    } finally {
      console.warn = originalWarn;
      loop.loop.stop();
    }
  });

  test("a restart with unlinked timing metadata resets allocation failure backoff to the floor", async () => {
    const oldEpoch = "00000000-0000-4000-8000-000000000001";
    const allocate = jest.fn(async () => bridgeProviderFixture(7));
    const register = jest.fn(async () => true);
    const { loop, scheduler, advance } = setup(undefined, undefined, {
      allocationFingerprint: "stable-persisted-scope",
      discover: async () => ({ kind: "bound", descriptor, state: { ...state(), allocationEpoch: oldEpoch } }),
      loadSchedules: async () => ({
        version: 1,
        allocation: { fingerprint: "stable-persisted-scope", epoch: oldEpoch },
        allocationRecovery: true,
        providers: { "azure-allocation": {
          lastAttemptAt: NOW - 1_000, nextAllowedAt: NOW + 900_000, failures: 5, retryAt: null,
        } },
      }),
      registerAllocation: register,
      azureAllocation: allocate,
    });
    try {
      await loop.tick();
      expect(register).not.toHaveBeenCalled();
      expect(scheduler.exportState().providers["azure-allocation"]).toMatchObject({
        failures: 0,
        nextAllowedAt: NOW - 1_000 + 30_000,
        retryAt: null,
      });
      await loop.trigger(null);
      expect(allocate).not.toHaveBeenCalled();
      advance(29_000);
      await loop.trigger(null);
      expect(allocate).toHaveBeenCalledTimes(1);
    } finally {
      loop.stop();
    }
  });

  test("a changed valid scope still honors inherited Retry-After in background and manual cycles", async () => {
    const oldEpoch = "00000000-0000-4000-8000-000000000001";
    const retryAt = NOW + 60 * 60_000;
    const allocation = jest.fn(async () => bridgeProviderFixture(7));
    const { loop, advance, scheduler } = setup(undefined, undefined, {
      allocationFingerprint: "new-valid-scope",
      discover: async () => ({ kind: "bound", descriptor, state: { ...state(), allocationEpoch: oldEpoch } }),
      loadSchedules: async () => ({
        version: 1,
        allocation: { fingerprint: "old-valid-scope", epoch: oldEpoch },
        providers: { "azure-allocation": {
          lastAttemptAt: NOW - 30_000, nextAllowedAt: retryAt, failures: 1, retryAt,
        } },
      }),
      registerAllocation: async () => true,
      azureAllocation: allocation,
    });
    try {
      await loop.tick();
      expect((await loop.trigger(null))?.waiting).toContain(AZURE_ALLOCATION.id);
      expect((await loop.trigger("manual", descriptor, state("manual")))?.waiting).toContain(AZURE_ALLOCATION.id);
      expect(allocation).not.toHaveBeenCalled();
      expect(scheduler.exportState().providers["azure-allocation"]?.retryAt).toBe(retryAt);
      advance(60 * 60_000);
      await loop.trigger(null);
      expect(allocation).toHaveBeenCalledTimes(1);
    } finally {
      loop.stop();
    }
  });

  test("a drain lock read failure keeps queued jobs in order, retries without a busy loop, and publishes once", async () => {
    let rejectLock = false;
    let rejectedLockReads = 0;
    const lockError = Object.assign(new Error("cannot read lock"), { code: "EIO" });
    const postCalls: Array<{
      requestId: string | null;
      providers: Array<{ kind: string; fetchedAt?: string; windows?: unknown[] }>;
    }> = [];
    const firstPost = Promise.withResolvers<void>();
    const releaseFirstPost = Promise.withResolvers<void>();
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown): void => { unhandled.push(reason); };
    const warnings: unknown[][] = [];
    const originalWarn = console.warn;
    console.warn = (...args: unknown[]) => { warnings.push(args); };
    const {
      loop, advance, setState, setObservation,
    } = setup(undefined, async () => {
      if (rejectLock) {
        rejectedLockReads++;
        throw lockError;
      }
      return true;
    }, {
      pollMs: 20,
      post: async (_descriptor, snapshot) => {
        postCalls.push({ requestId: snapshot.requestId, providers: snapshot.providers });
        if (postCalls.length === 1) {
          firstPost.resolve();
          await releaseFirstPost.promise;
        }
        return "accepted";
      },
    });
    process.on("unhandledRejection", onUnhandled);
    const queue = (loop as unknown as { publicationQueue: unknown[] }).publicationQueue;
    try {
      setState(state());
      await loop.tick();
      await firstPost.promise;
      setState(state("req-lock"));
      advance(1_000);
      await loop.tick();
      for (let attempt = 0; attempt < 50 && queue.length < 1; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 1));
      }
      expect(queue).toHaveLength(1);
      const base = bridgeProviderFixture(6);
      const observation = {
        ...base,
        fetchedAt: new Date(NOW + 2_000).toISOString(),
        windows: [{ ...base.windows[0], id: "requests", label: "Requests" }],
      };
      setObservation(observation);
      let passiveSettled = false;
      const passiveStarted = loop.trigger(null, descriptor, state());
      passiveStarted.then(() => { passiveSettled = true; });
      for (let attempt = 0; attempt < 50 && queue.length < 2; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 1));
      }
      expect(queue).toHaveLength(2);
      expect(postCalls).toHaveLength(1);
      rejectLock = true;
      releaseFirstPost.resolve();

      // Persistent lock failure preserves both queued jobs and their order.
      // Retries happen once per poll interval, not in a rejection microtask loop.
      await new Promise((resolve) => setTimeout(resolve, 95));
      expect(queue).toHaveLength(2);
      expect(passiveSettled).toBe(false);
      expect(postCalls).toHaveLength(1);
      expect(rejectedLockReads).toBeGreaterThanOrEqual(2);
      expect(rejectedLockReads).toBeLessThan(8);
      expect(unhandled).toEqual([]);
      expect(warnings).toHaveLength(1);
      expect(String(warnings[0]?.[0])).toContain("(EIO)");
      expect(warnings[0]?.[0]).not.toContain("cannot read lock");

      // Recovery drains the preserved jobs once in the original order. The
      // passive job retains the observation captured while lock reads failed.
      rejectLock = false;
      await passiveStarted;
      expect(queue).toHaveLength(0);
      expect(postCalls.map((post) => post.requestId)).toEqual([null, "req-lock", null]);
      expect(postCalls[1].providers[6]).toBeDefined();
      expect(postCalls[2].providers[6]).toEqual(observation);
      expect(unhandled).toEqual([]);
    } finally {
      rejectLock = false;
      releaseFirstPost.resolve();
      process.off("unhandledRejection", onUnhandled);
      console.warn = originalWarn;
      loop.stop();
    }
  });

  test("credential events map an integration to every bridge row that shares it", () => {
    expect(bridgeRowsForIntegration("opencode").map((row) => row.id)).toEqual(["opencode-go", "opencode"]);
    expect(bridgeRowsForIntegration("openai").map((row) => row.id)).toEqual(["openai"]);
    expect(bridgeRowsForIntegration("missing")).toEqual([]);
  });

  test("a credential event clears the failure state of every shared row", async () => {
    const { loop, scheduler, advance } = setup(async (id) => {
      if (id === "opencode-go" || id === "opencode") {
        return { ok: false, state: "error", code: "bad_response", message: "Unreadable." };
      }
      return outcomes(id);
    });
    await loop.tick();
    await loop.trigger(null);
    for (let attempt = 0; attempt < 4; attempt++) {
      advance(900_000);
      await loop.trigger(null);
    }
    const failed = scheduler.exportState().providers;
    expect(failed["opencode-go"]!.failures).toBe(5);
    expect(failed.opencode!.failures).toBe(5);

    advance(1_000);
    await loop.credentialEvent(["opencode-go", "opencode"]);
    const cleared = scheduler.exportState().providers;
    expect(cleared["opencode-go"]!.failures).toBe(0);
    expect(cleared.opencode!.failures).toBe(0);
    loop.stop();
  });

  test("a hung credential lookup times out and does not hold the next cycle", async () => {
    jest.useFakeTimers();
    const { loop, posts, advance } = setup(async () => new Promise<CredentialOutcome>(() => {}));
    try {
      const first = loop.trigger("first", descriptor, state("first"));
      advance(10_000);
      jest.advanceTimersByTime(10_000);
      const result = await first;
      expect(result?.providers).toHaveLength(8);
      expect(result?.providers.filter((entry) => entry.error?.code === "timeout")).toHaveLength(6);
      const second = await loop.trigger("second", descriptor, state("second"));
      expect(second?.providers).toHaveLength(8);
      expect(posts.map((post) => post.requestId)).toEqual(["first", "second"]);
    } finally {
      loop.stop();
      jest.useRealTimers();
    }
  }, 1_000);

  test("first bind starts an autonomous cycle even with no pending request", async () => {
    const { loop, credentialCount } = setup();
    await loop.tick();
    expect(credentialCount()).toBe(6);
    await loop.trigger(null);
  });

  test("a displaced coordinator cannot finish publishing or start another cycle", async () => {
    let owns = true;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const { loop, credentialCount, posts } = setup(async (id) => {
      await gate;
      return outcomes(id);
    }, async () => owns);
    const pending = loop.trigger("first", descriptor, state("first"));
    await Promise.resolve();
    await Promise.resolve();
    expect(credentialCount()).toBe(6);
    owns = false;
    await loop.tick();
    expect(await pending).toBeNull();
    release();
    expect(await loop.trigger("second", descriptor, state("second"))).toBeNull();
    expect(posts).toHaveLength(0);
  });

  test("a manual request covers all providers, without probing Azure or including secrets", async () => {
    const { loop, posts, fetches } = setup();
    const result = await loop.trigger("req-1", descriptor, state("req-1"));
    expect(result?.providers).toHaveLength(8);
    expect(result?.fetched).toHaveLength(6);
    expect(posts).toHaveLength(1);
    expect(posts[0].requestId).toBe("req-1");
    expect(fetches).toHaveLength(7);
    const text = JSON.stringify(posts[0]);
    expect(text).not.toContain('"secret"');
    expect(text).not.toContain("Bearer");
    expect(text).not.toContain('"key"');
    expect(result?.providers.filter((provider) => provider.state === "ok")).toHaveLength(6);
    expect(result?.providers.find((provider) => provider.kind === AZURE_ALLOCATION.kind)?.state).toBe("unconfigured");
    expect(result?.providers.find((provider) => provider.kind === AZURE_OBSERVATION.kind)?.windows).toEqual([]);
  });

  test("a second trigger inside the minimum acknowledges with cached entries", async () => {
    const { loop, posts, fetches, advance, credentialCount } = setup();
    await loop.trigger("req-1", descriptor, state("req-1"));
    expect(credentialCount()).toBe(6);
    advance(1_000);
    await loop.trigger("req-2", descriptor, state("req-2"));
    expect(fetches).toHaveLength(7);
    expect(credentialCount()).toBe(6);
    expect(posts).toHaveLength(2);
    expect(posts[1].requestId).toBe("req-2");
    expect(posts[1].providers).toHaveLength(8);
    const first = posts[0].providers[0] as { fetchedAt?: string };
    const second = posts[1].providers[0] as { fetchedAt?: string };
    expect(second.fetchedAt).toBe(first.fetchedAt);
  });

  test("a passive update publishes a complete result without refetching other providers", async () => {
    const { loop, posts, advance, setObservation, credentialCount } = setup();
    try {
      await loop.tick();
      await loop.trigger(null);
      const first = bridgeProviderFixture(6);
      const second = {
        ...first, fetchedAt: new Date(NOW + 500).toISOString(),
        windows: [{ ...first.windows[0], id: "requests", label: "Requests" }],
      };
      const before = posts.length;
      setObservation(first);
      setObservation(second);
      advance(1000);
      await loop.tick();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(credentialCount()).toBe(6);
      expect(posts).toHaveLength(before + 1);
      expect(posts.at(-1)?.providers).toContainEqual(second);
      expect(posts.at(-1)?.providers).not.toContainEqual(first);
      advance(1000);
      await loop.tick();
      expect(posts).toHaveLength(before + 1);
    } finally {
      loop.stop();
    }
  });

  test.each(["discovery", "scheduled", "failed manual POST"] as const)(
    "serializes a pending manual POST with %s and promptly publishes the passive observation",
    async (scenario) => {
      let now = NOW;
      const bridge = new BridgeService({ serverId, now: () => now });
      const { requestId } = bridge.admit();
      const started = Promise.withResolvers<void>();
      const release = Promise.withResolvers<void>();
      const acknowledged = Promise.withResolvers<void>();
      const passive = Promise.withResolvers<void>();
      const order: Array<string | null> = [];
      const observation = { ...bridgeProviderFixture(6), fetchedAt: new Date(NOW + 1000).toISOString() };
      const { loop, setObservation, credentialCount } = setup(undefined, undefined, {
        now: () => now,
        discover: async () => ({ kind: "bound", descriptor, state: bridge.state() }),
        post: async (_descriptor, snapshot) => {
          order.push(snapshot.requestId);
          if (snapshot.requestId && order.length === 1) {
            started.resolve();
            await release.promise;
            if (scenario === "failed manual POST") return "failed";
          }
          const result = bridge.accept(snapshot);
          if (!result.ok) throw new Error(result.message);
          if (snapshot.requestId) {
            if (scenario === "failed manual POST") expect(snapshot.providers).toContainEqual(observation);
            acknowledged.resolve();
          } else {
            expect(snapshot.providers).toContainEqual(observation);
            passive.resolve();
          }
          return "accepted";
        },
      });
      try {
        await loop.tick();
        await started.promise;
        now += 1000;
        setObservation(observation);
        await loop.tick();
        const scheduled = scenario === "scheduled" ? loop.trigger(null) : undefined;
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(order).toEqual([requestId]);
        expect(bridge.pending()).toBe(true);
        release.resolve();
        await new Promise((resolve) => setTimeout(resolve, 0));
        if (scenario === "failed manual POST") {
          expect(bridge.pending()).toBe(true);
          now += 1000;
          await loop.tick();
        }
        await acknowledged.promise;
        expect(bridge.pending()).toBe(false);
        await scheduled;
        await new Promise((resolve) => setTimeout(resolve, 0));
        now += 1000;
        await loop.tick();
        if (scenario === "failed manual POST") {
          // The retried acknowledgement already included the observation.
          await new Promise((resolve) => setTimeout(resolve, 0));
          expect(order).toEqual([requestId, requestId]);
        } else {
          await passive.promise;
          expect(order).toEqual([requestId, null]);
        }
        expect(credentialCount()).toBe(6);
      } finally {
        release.resolve();
        loop.stop();
      }
    },
    2000,
  );

  test("a timer and a manual trigger share one provider cycle and one acknowledgement", async () => {
    const { loop, posts, fetches } = setup();
    const manual = loop.trigger("req-1", descriptor, state("req-1"));
    const timer = loop.trigger(null, descriptor, state());
    await Promise.all([manual, timer]);
    expect(fetches).toHaveLength(7);
    expect(posts).toHaveLength(1);
    expect(posts.map((post) => post.requestId)).toEqual(["req-1"]);
  });

  test("a manual acknowledgement preempts a same-cycle poll inside the real publication deadline", async () => {
    let clock = NOW;
    const deadlineAt = NOW + 12_000;
    const bridge = new BridgeService({ serverId, now: () => clock });
    const admitted = bridge.admit();
    expect(admitted.deadlineAt).toBe(deadlineAt);
    clock = NOW + 8_000;
    const gate = Promise.withResolvers<void>();
    const started = Array.from({ length: 6 }, () => Promise.withResolvers<void>());
    let startedCount = 0;
    const posts: Array<{ requestId: string | null; timeoutMs: number | undefined }> = [];
    const rejected: number[] = [];
    const { loop } = setup(undefined, undefined, {
      now: () => clock,
      credentials: async (id) => {
        started[startedCount++]?.resolve();
        await gate.promise;
        return outcomes(id);
      },
      discover: async () => ({ kind: "bound", descriptor, state: state() }),
      post: async (_descriptor, snapshot, timeoutMs) => {
        posts.push({ requestId: snapshot.requestId, timeoutMs });
        const accepted = bridge.accept(snapshot);
        if (!accepted.ok) {
          rejected.push(accepted.status);
          return "obsolete";
        }
        // The service accepts while within its deadline; a slow response then
        // consumes the caller's remaining publication window.
        await new Promise((resolve) => setTimeout(resolve, snapshot.requestId ? 10 : 30));
        clock = deadlineAt + 50;
        return "accepted";
      },
    });
    try {
      const poll = loop.trigger(null, descriptor, state());
      await started[0].promise;
      const manual = loop.trigger(admitted.requestId, descriptor, {
        ...state(admitted.requestId), deadlineAt: admitted.deadlineAt,
      });
      expect(clock).toBeLessThan(deadlineAt);
      // Cycle work still has its one-second publication allowance.
      clock = deadlineAt - 1_100;
      gate.resolve();
      await Promise.all([poll, manual]);
      expect(rejected).toEqual([]);
      expect(posts).toEqual([{ requestId: admitted.requestId, timeoutMs: 1_000 }]);
      expect(bridge.pending()).toBe(false);
      expect(bridge.isExpired()).toBe(false);
    } finally {
      gate.resolve();
      loop.stop();
    }
  });

  test("discovery keeps polling while provider work is still running", async () => {
    const { loop, setState, setGate, discoverCount, posts, advance } = setup();
    let release!: () => void;
    setGate(new Promise<void>((resolve) => {
      release = resolve;
    }));
    setState(state("req-9"));
    await loop.tick();
    const afterFirst = discoverCount();
    advance(1_000);
    await loop.tick();
    expect(discoverCount()).toBeGreaterThan(afterFirst);
    release();
    const deadline = Date.now() + 2_000;
    while (posts.length === 0 && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect(posts.map((post) => post.requestId)).toContain("req-9");
  });

  test("starts a new cycle after the bridge reappears", async () => {
    const { loop, advance, setMissing, credentialCount } = setup();
    await loop.tick();
    await loop.trigger(null);
    const before = credentialCount();
    setMissing(true);
    advance(2_000);
    await loop.tick();
    expect(loop.boundServerId()).toBeNull();
    setMissing(false);
    advance(5_000);
    await loop.tick();
    await loop.trigger(null);
    expect(loop.boundServerId()).toBe(serverId);
    expect(credentialCount()).toBeGreaterThan(before);
  });

  test("schedules the next cycle from the provider due time, not from bind", async () => {
    const { loop, advance } = setup();
    await loop.tick();
    await loop.trigger(null);
    const spy = jest.spyOn(globalThis, "setTimeout");
    try {
      advance(4_000);
      await loop.trigger(null);
      const delays = spy.mock.calls
        .map((call) => call[1])
        .filter((delay): delay is number => typeof delay === "number");
      expect(delays).toContain(296_000);
    } finally {
      spy.mockRestore();
      loop.stop();
    }
  });

  test("teardown clears timers and can start again", () => {
    jest.useFakeTimers();
    const { loop } = setup();
    try {
      loop.start();
      expect(jest.getTimerCount()).toBe(1);
      loop.stop();
      expect(jest.getTimerCount()).toBe(0);
      loop.start();
      expect(jest.getTimerCount()).toBe(1);
      loop.stop();
    } finally {
      jest.useRealTimers();
    }
  });
});
