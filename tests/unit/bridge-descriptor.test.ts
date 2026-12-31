import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { chmod, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { BridgeDescriptorWriter } from "../../src/service/bridge-descriptor.ts";
import { BridgeService } from "../../src/service/bridge.ts";
import {
  AZURE_COST_EVENT_MIN_INTERVAL_MS,
  bridgeMinimums,
  bridgeProviderIds,
  LEGACY_BRIDGE_PROVIDER_IDS,
} from "../../src/core/bridge.ts";
import { bridgesDir, descriptorPath, pluginStatePath } from "../../src/core/bridge-path.ts";
import { discover } from "../../src/opencode-plugin/bridge.ts";
import { createLoop } from "../../src/opencode-plugin/index.ts";
import { azureCostFingerprint } from "../../src/providers/azure-cost.ts";
import type { RunAz } from "../../src/providers/azure-cost.ts";
import type { BridgeSnapshot, BridgeState } from "../../src/core/types.ts";
import { NOW } from "../fixtures/provider.ts";

const previous = process.env.XDG_CONFIG_HOME;
let root: string;
const servers: Array<{ close: () => Promise<void> }> = [];

const stateFor = (serverId: string, version: 1 | 2 | 3): BridgeState => ({
  version,
  serverId,
  providers: [...bridgeProviderIds(version)],
  refreshRequested: false,
  requestId: null,
  deadlineAt: null,
  providerMinimums: bridgeMinimums(version),
  serverTime: NOW,
  ...(version >= 2 ? { allocationEpoch: null } : {}),
});

const startBridge = async (serverId: string, token: string): Promise<number> => {
  const server = createServer((request, response) => {
    if (request.headers.authorization !== `Bearer ${token}`) {
      response.writeHead(401).end("{}");
      return;
    }
    if (request.url === "/bridge/state") {
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify(stateFor(serverId, 1)));
      return;
    }
    if (request.url === "/bridge/state?version=3") {
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify(stateFor(serverId, 3)));
      return;
    }
    response.writeHead(404).end("{}");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  servers.push({
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  });
  return (server.address() as AddressInfo).port;
};

beforeAll(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), "quota-bridges-"));
  process.env.XDG_CONFIG_HOME = root;
  await mkdir(bridgesDir(), { recursive: true, mode: 0o700 });
});

afterAll(async () => {
  for (const server of servers) await server.close();
  if (previous === undefined) delete process.env.XDG_CONFIG_HOME;
  else process.env.XDG_CONFIG_HOME = previous;
  await rm(root, { recursive: true, force: true });
});

const startPersistenceBridge = async (serverId: string, initialEpoch: string | null) => {
  const bridge = new BridgeService({ serverId });
  bridge.restoreAllocationEpoch(initialEpoch);
  const changes: Array<{ previous: string | null; epoch: string | null }> = [];
  const snapshots: BridgeSnapshot[] = [];
  let token = "";
  const server = createServer(async (request, response) => {
    if (request.headers.authorization !== `Bearer ${token}`) return response.writeHead(401).end();
    if (request.url === "/bridge/state?version=3") {
      return response.writeHead(200).end(JSON.stringify(bridge.state(3)));
    }
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString());
    if (request.url === "/bridge/azure-scope" || request.url === "/bridge/allocation-scope") {
      changes.push(body);
      const change = bridge.changeAllocationEpoch(body.previous, body.epoch);
      return response.writeHead(change === "conflict" ? 409 : 200).end("{}");
    }
    const result = bridge.accept(body);
    if (result.ok) snapshots.push(result.snapshot);
    return response.writeHead(result.ok ? 200 : result.status).end("{}");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  servers.push({ close: () => new Promise<void>((resolve) => server.close(() => resolve())) });
  const writer = new BridgeDescriptorWriter(serverId, (server.address() as AddressInfo).port);
  token = writer.descriptor().token;
  await writer.publish();
  return { bridge, writer, changes, snapshots };
};

const waitFor = async (condition: () => boolean): Promise<void> => {
  for (let attempt = 0; attempt < 200 && !condition(); attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  expect(condition()).toBe(true);
};

const costRun = (subscription: () => string): RunAz => async (_command, args) => {
  if (args.includes("get-access-token")) {
    throw Object.assign(new Error("offline test stub"), { code: "ENOENT" });
  }
  expect(args).toEqual(["account", "show", "--query", "id", "--output", "tsv", "--only-show-errors"]);
  return `${subscription()}\n`;
};

describe("bridge descriptor and discovery", () => {
  test("writes protected descriptors carrying legacy six providers and protocol 3 support", async () => {
    const first = "1".repeat(64);
    const second = "2".repeat(64);
    const a = new BridgeDescriptorWriter(first, 1111, () => NOW);
    const b = new BridgeDescriptorWriter(second, 2222, () => NOW);
    await a.publish();
    await b.publish();
    expect(descriptorPath(first)).not.toBe(descriptorPath(second));
    const parsed = JSON.parse(await readFile(descriptorPath(first), "utf8"));
    expect(parsed).toMatchObject({
      version: 1,
      serverId: first,
      port: 1111,
      providers: [...LEGACY_BRIDGE_PROVIDER_IDS],
      protocol: 2,
      protocols: [1, 2, 3],
    });
    expect(JSON.stringify(parsed)).not.toContain("apiKey");
    expect(JSON.stringify(parsed)).not.toContain("accessToken");
    if (process.platform !== "win32") {
      expect((await stat(descriptorPath(first))).mode & 0o777).toBe(0o600);
      expect((await stat(bridgesDir())).mode & 0o777).toBe(0o700);
    }
    await a.cleanup();
    await b.cleanup();
  });

  test("publication waits for the descriptor lock", async () => {
    const serverId = "7".repeat(64);
    const writer = new BridgeDescriptorWriter(serverId, 7777, () => NOW);
    const lock = `${descriptorPath(serverId)}.lock`;
    await mkdir(lock);
    let published = false;
    const pending = writer.publish().then(() => { published = true; });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(published).toBe(false);
    await rm(lock, { recursive: true, force: true });
    await pending;
    expect(published).toBe(true);
    expect(JSON.parse(await readFile(descriptorPath(serverId), "utf8")).port).toBe(7777);
    await expect(writer.cleanup()).resolves.toBe(true);
  });

  test("cleanup rechecks ownership after waiting for the lock", async () => {
    const serverId = "8".repeat(64);
    const old = new BridgeDescriptorWriter(serverId, 8888, () => NOW);
    await old.publish();
    const lock = `${descriptorPath(serverId)}.lock`;
    await mkdir(lock);
    let cleaned: boolean | undefined;
    const pending = old.cleanup().then((result) => { cleaned = result; });
    await new Promise((resolve) => setTimeout(resolve, 30));
    const replacement = { ...old.descriptor(), token: "e".repeat(64), port: 9999 };
    await writeFile(descriptorPath(serverId), JSON.stringify(replacement), { mode: 0o600 });
    await rm(lock, { recursive: true, force: true });
    await pending;
    expect(cleaned).toBe(false);
    expect(JSON.parse(await readFile(descriptorPath(serverId), "utf8")).port).toBe(9999);
    await rm(descriptorPath(serverId));
  });

  test("cleanup never removes a replacement process's descriptor", async () => {
    const serverId = "3".repeat(64);
    const old = new BridgeDescriptorWriter(serverId, 3333, () => NOW);
    await old.publish();
    const replacement = { ...old.descriptor(), token: "f".repeat(64), port: 4444 };
    await writeFile(descriptorPath(serverId), JSON.stringify(replacement), { mode: 0o600 });
    expect(await old.cleanup()).toBe(false);
    expect(JSON.parse(await readFile(descriptorPath(serverId), "utf8")).token).toBe("f".repeat(64));
    await rm(descriptorPath(serverId));
  });

  test("binds a sole live endpoint and refuses several without a selector", async () => {
    const oneId = "4".repeat(64);
    const oneToken = "a".repeat(64);
    const onePort = await startBridge(oneId, oneToken);
    const one = new BridgeDescriptorWriter(oneId, onePort, () => NOW);
    await writeFile(
      descriptorPath(oneId),
      JSON.stringify({ ...one.descriptor(), token: oneToken }),
      { mode: 0o600 },
    );
    const bound = await discover();
    expect(bound).toMatchObject({ kind: "bound", descriptor: { serverId: oneId, port: onePort } });
    if (bound.kind === "bound") expect(bound.state.version).toBe(3);

    const twoId = "5".repeat(64);
    const twoToken = "b".repeat(64);
    const twoPort = await startBridge(twoId, twoToken);
    const two = new BridgeDescriptorWriter(twoId, twoPort, () => NOW);
    await writeFile(
      descriptorPath(twoId),
      JSON.stringify({ ...two.descriptor(), token: twoToken }),
      { mode: 0o600 },
    );
    expect(await discover()).toMatchObject({ kind: "ambiguous", count: 2 });
    expect(await discover(twoId)).toMatchObject({ kind: "bound", descriptor: { serverId: twoId } });

    await one.cleanup();
    await two.cleanup();
  });

  test("a new plugin negotiates the v1 six-provider state with an older descriptor", async () => {
    const id = "f".repeat(64);
    const token = "c".repeat(64);
    const port = await startBridge(id, token);
    const writer = new BridgeDescriptorWriter(id, port, () => NOW);
    const older = { ...writer.descriptor(), token, protocol: 2 as const, protocols: undefined };
    await writeFile(descriptorPath(id), JSON.stringify(older), { mode: 0o600 });
    const bound = await discover(id);
    expect(bound).toMatchObject({ kind: "bound", state: { version: 1, providers: [...LEGACY_BRIDGE_PROVIDER_IDS] } });
    await rm(descriptorPath(id));
  });

  test("a missing descriptor, wrong token or refused connection is not live", async () => {
    expect(await discover("6".repeat(64))).toMatchObject({ kind: "selection-required" });

    const id = "7".repeat(64);
    const port = await startBridge(id, "c".repeat(64));
    const wrong = new BridgeDescriptorWriter(id, port, () => NOW);
    const descriptor = { ...wrong.descriptor(), token: "d".repeat(64) };
    await writeFile(descriptorPath(id), JSON.stringify(descriptor), { mode: 0o600 });
    expect(await discover(id)).toMatchObject({ kind: "missing" });
    await rm(descriptorPath(id));

    const refused = new BridgeDescriptorWriter("8".repeat(64), 9, () => NOW);
    await refused.publish();
    expect(await discover("8".repeat(64))).toMatchObject({ kind: "missing" });
    await refused.cleanup();
  });

  const subscription = "20000000-0000-4000-8000-000000000011";
  const costOptions = (serverId: string) => ({ bridgeServerId: serverId });

  test("Azure cost scope timing failure leaves marker unchanged and restart recovers old backoff", async () => {
    if (process.platform === "win32" ||
        (typeof process.getuid === "function" && process.getuid() === 0)) return;
    const serverId = "c".repeat(64);
    const oldEpoch = "00000000-0000-4000-8000-000000000011";
    const oldFingerprint = "a".repeat(64);
    const lastAttemptAt = Date.now() - 1_000;
    const fingerprint = azureCostFingerprint(subscription);
    const { bridge, writer, changes, snapshots } = await startPersistenceBridge(serverId, oldEpoch);
    const timingPath = pluginStatePath(serverId);
    const markerPath = timingPath.replace(/\.json$/, ".azure-scope");
    await mkdir(path.dirname(timingPath), { recursive: true });
    await writeFile(timingPath, JSON.stringify({
      version: 1,
      allocationEpoch: oldEpoch,
      providers: { "azure-cost": {
        lastAttemptAt, nextAllowedAt: lastAttemptAt + 900_000, failures: 5, retryAt: null,
      } },
    }));
    await writeFile(markerPath, JSON.stringify({ fingerprint: oldFingerprint, epoch: oldEpoch }));
    const originalWarn = console.warn;
    console.warn = () => {};
    let loop = await createLoop({ options: costOptions(serverId) }, undefined, { run: costRun(() => subscription) });
    try {
      await chmod(path.dirname(timingPath), 0o500);
      await loop.tick();
      await chmod(path.dirname(timingPath), 0o700);
      expect(JSON.parse(await readFile(markerPath, "utf8"))).toEqual({
        fingerprint: oldFingerprint, epoch: oldEpoch,
      });
      expect(JSON.parse(await readFile(timingPath, "utf8")).allocationEpoch).toBe(oldEpoch);
      expect(changes).toEqual([{ previous: oldEpoch, epoch: null }]);
      expect(bridge.state(3).allocationEpoch).toBeNull();
      expect(snapshots).toEqual([]);
      loop.stop();

      loop = await createLoop({ options: costOptions(serverId) }, undefined, { run: costRun(() => subscription) });
      await loop.tick();
      await waitFor(() => snapshots.length > 0);
      await loop.flush();
      const marker = JSON.parse(await readFile(markerPath, "utf8"));
      const timing = JSON.parse(await readFile(timingPath, "utf8"));
      expect(marker.fingerprint).toBe(fingerprint);
      expect(marker.epoch).not.toBe(oldEpoch);
      expect(timing.allocationEpoch).toBe(marker.epoch);
      expect(timing.providers["azure-cost"]).toMatchObject({
        failures: 0,
        nextAllowedAt: lastAttemptAt + AZURE_COST_EVENT_MIN_INTERVAL_MS,
      });
      expect(changes).toEqual([
        { previous: oldEpoch, epoch: null },
        { previous: null, epoch: marker.epoch },
      ]);
      expect(bridge.state(3).allocationEpoch).toBe(marker.epoch);
    } finally {
      console.warn = originalWarn;
      await chmod(path.dirname(timingPath), 0o700).catch(() => undefined);
      loop.stop();
      await writer.cleanup();
    }
  });

  test("Azure cost marker failure exposes no unregistered epoch and restart replaces orphan timing", async () => {
    const serverId = "d".repeat(64);
    const oldEpoch = "00000000-0000-4000-8000-000000000012";
    const lastAttemptAt = Date.now() - 1_000;
    const fingerprint = azureCostFingerprint(subscription);
    const { bridge, writer, changes, snapshots } = await startPersistenceBridge(serverId, oldEpoch);
    const timingPath = pluginStatePath(serverId);
    const markerPath = timingPath.replace(/\.json$/, ".azure-scope");
    await mkdir(path.dirname(timingPath), { recursive: true });
    await writeFile(timingPath, JSON.stringify({
      version: 1,
      allocationEpoch: oldEpoch,
      providers: { "azure-cost": {
        lastAttemptAt, nextAllowedAt: lastAttemptAt + 900_000, failures: 5, retryAt: null,
      } },
    }));
    await rm(markerPath, { recursive: true, force: true });
    await mkdir(markerPath);
    const originalWarn = console.warn;
    console.warn = () => {};
    let loop = await createLoop({ options: costOptions(serverId) }, undefined, { run: costRun(() => subscription) });
    try {
      await loop.tick();
      const orphanTiming = JSON.parse(await readFile(timingPath, "utf8"));
      expect(typeof orphanTiming.allocationEpoch).toBe("string");
      expect(orphanTiming.allocationEpoch).not.toBe(oldEpoch);
      expect(orphanTiming.providers["azure-cost"]).toMatchObject({
        failures: 0,
        nextAllowedAt: lastAttemptAt + AZURE_COST_EVENT_MIN_INTERVAL_MS,
      });
      expect(changes).toEqual([{ previous: oldEpoch, epoch: null }]);
      expect(bridge.state(3).allocationEpoch).toBeNull();
      expect(snapshots).toEqual([]);
      loop.stop();

      await rm(markerPath, { recursive: true, force: true });
      loop = await createLoop({ options: costOptions(serverId) }, undefined, { run: costRun(() => subscription) });
      await loop.tick();
      await waitFor(() => snapshots.length > 0);
      await loop.flush();
      const marker = JSON.parse(await readFile(markerPath, "utf8"));
      const timing = JSON.parse(await readFile(timingPath, "utf8"));
      expect(marker.fingerprint).toBe(fingerprint);
      expect(marker.epoch).not.toBe(oldEpoch);
      expect(marker.epoch).not.toBe(orphanTiming.allocationEpoch);
      expect(timing.allocationEpoch).toBe(marker.epoch);
      expect(timing.providers["azure-cost"]).toMatchObject({
        failures: 0,
        nextAllowedAt: lastAttemptAt + AZURE_COST_EVENT_MIN_INTERVAL_MS,
      });
      expect(changes).toEqual([
        { previous: oldEpoch, epoch: null },
        { previous: null, epoch: marker.epoch },
      ]);
      expect(bridge.state(3).allocationEpoch).toBe(marker.epoch);
    } finally {
      console.warn = originalWarn;
      await rm(markerPath, { recursive: true, force: true });
      loop.stop();
      await writer.cleanup();
    }
  });

  test("switching the CLI default subscription or signing out clears the old scope on reload", async () => {
    const serverId = "e".repeat(64);
    const firstSubscription = "20000000-0000-4000-8000-000000000021";
    const secondSubscription = "20000000-0000-4000-8000-000000000022";
    const { bridge, writer, changes, snapshots } = await startPersistenceBridge(serverId, null);
    const timingPath = pluginStatePath(serverId);
    const markerPath = timingPath.replace(/\.json$/, ".azure-scope");
    let current: string | null = firstSubscription;
    let defaultCalls = 0;
    let tokenCalls = 0;
    const run: RunAz = async (command, args) => {
      expect(command).toBe("az");
      if (args.includes("get-access-token")) {
        tokenCalls++;
        throw Object.assign(new Error("offline token test stub"), { code: "ENOENT" });
      }
      expect(args).toEqual(["account", "show", "--query", "id", "--output", "tsv", "--only-show-errors"]);
      defaultCalls++;
      if (current === null) throw { stderr: "ERROR: Please run 'az login' to setup account." };
      return `${current}\n`;
    };
    let loop = await createLoop({ options: costOptions(serverId) }, undefined, { run });
    try {
      await loop.tick();
      await waitFor(() => snapshots.length === 1);
      await loop.flush();
      const firstMarker = JSON.parse(await readFile(markerPath, "utf8"));
      const firstTiming = JSON.parse(await readFile(timingPath, "utf8"));
      expect(defaultCalls).toBe(1);
      expect(tokenCalls).toBeGreaterThan(0);
      expect(firstMarker.fingerprint).toBe(azureCostFingerprint(firstSubscription));
      expect(firstTiming.allocationEpoch).toBe(firstMarker.epoch);
      expect(changes).toEqual([{ previous: null, epoch: firstMarker.epoch }]);
      expect(bridge.state(3).allocationEpoch).toBe(firstMarker.epoch);
      loop.stop();

      current = secondSubscription;
      loop = await createLoop({ options: costOptions(serverId) }, undefined, { run });
      await loop.tick();
      await waitFor(() => snapshots.length > 1);
      await loop.flush();
      const secondMarker = JSON.parse(await readFile(markerPath, "utf8"));
      const secondTiming = JSON.parse(await readFile(timingPath, "utf8"));
      expect(defaultCalls).toBe(2);
      expect(secondMarker.fingerprint).toBe(azureCostFingerprint(secondSubscription));
      expect(secondMarker.fingerprint).not.toBe(firstMarker.fingerprint);
      expect(secondMarker.epoch).not.toBe(firstMarker.epoch);
      expect(secondTiming.allocationEpoch).toBe(secondMarker.epoch);
      expect(changes).toEqual([
        { previous: null, epoch: firstMarker.epoch },
        { previous: firstMarker.epoch, epoch: null },
        { previous: null, epoch: secondMarker.epoch },
      ]);
      expect(bridge.state(3).allocationEpoch).toBe(secondMarker.epoch);
      expect(JSON.stringify(snapshots.at(-1))).not.toContain(firstSubscription);
      expect(JSON.stringify(snapshots.at(-1))).not.toContain(secondSubscription);
      loop.stop();

      current = null;
      const callsBeforeSignOut = tokenCalls;
      const snapshotsBeforeSignOut = snapshots.length;
      loop = await createLoop({ options: costOptions(serverId) }, undefined, { run });
      await loop.tick();
      await waitFor(() => snapshots.length > snapshotsBeforeSignOut);
      await loop.flush();
      expect(defaultCalls).toBe(3);
      expect(tokenCalls).toBe(callsBeforeSignOut);
      expect(changes.at(-1)).toEqual({ previous: secondMarker.epoch, epoch: null });
      expect(bridge.state(3).allocationEpoch).toBeNull();
      expect(snapshots.at(-1)?.providers.find((provider) => provider.kind === "azure-cost"))
        .toMatchObject({ state: "unconfigured", error: { code: "not_configured" } });
    } finally {
      loop.stop();
      await writer.cleanup();
      await rm(markerPath, { recursive: true, force: true });
      await rm(timingPath, { recursive: true, force: true });
    }
  });
});
