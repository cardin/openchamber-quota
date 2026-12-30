import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  AZURE_COST,
  BRIDGE_PROVIDERS,
  isBridgeConnectionId,
} from "../core/bridge.ts";
import { serverIdFor } from "../core/bridge-path.ts";
import {
  bridgeUnavailableMessage,
  isBridgeNotice,
  isStaleSample,
  markBridgePending,
  markBridgeUnavailable,
  mergeBridgeResult,
  notConfiguredEntry,
} from "../core/snapshot-merge.ts";
import type {
  BridgeSnapshot,
  BridgeState,
  ProviderSnapshot,
  Snapshot,
} from "../core/types.ts";
import type { SettingsService } from "./settings.ts";
import { BridgeService } from "./bridge.ts";
import { validateSnapshot } from "./snapshot-schema.ts";

type Deps = {
  dataDir: string;
  now?: () => number;
  bridge?: BridgeService;
  settings?: SettingsService;
};

type CacheFile = Snapshot & {
  bridgeConnected?: boolean;
  bridgePublication?: number;
  bridgeVersion?: 1 | 2 | 3;
  allocationEpoch?: string | null;
  lastSuccess?: Record<string, ProviderSnapshot>;
};

export class SnapshotService {
  private readonly providers = new Map<string, ProviderSnapshot>();
  private readonly lastSuccess = new Map<string, ProviderSnapshot>();
  private generatedAt = new Date(0).toISOString();
  private readonly now: () => number;
  private readonly bridge: BridgeService;
  private bridgeConnected = false;
  private bridgeVersion: 1 | 2 | 3 | undefined;
  private cacheWrites = Promise.resolve();

  constructor(private readonly deps: Deps) {
    this.now = deps.now ?? Date.now;
    this.bridge =
      deps.bridge ??
      new BridgeService({ serverId: serverIdFor(deps.dataDir), now: this.now });
  }

  async loadCache(): Promise<void> {
    try {
      const cached = JSON.parse(
        await readFile(path.join(this.deps.dataDir, "cache.json"), "utf8"),
      ) as CacheFile;
      const providers = Array.isArray(cached.providers)
        ? cached.providers.filter(
            (provider) => provider && isBridgeConnectionId(provider.connectionId),
          )
        : [];
      if (
        !validateSnapshot({
          version: cached.version,
          generatedAt: cached.generatedAt,
          providers,
        })
      ) {
        return;
      }
      this.generatedAt = cached.generatedAt;
      this.bridgeConnected = cached.bridgeConnected === true ||
        Object.keys(cached.lastSuccess ?? {}).some(isBridgeConnectionId) ||
        providers.some((provider) => provider.fetchedAt);
      this.bridge.restorePublication(cached.bridgePublication);
      this.bridge.restoreAllocationEpoch(cached.allocationEpoch);
      if (cached.bridgeVersion === 1 || cached.bridgeVersion === 2 || cached.bridgeVersion === 3) {
        this.bridgeVersion = cached.bridgeVersion;
      }
      const success = (provider: ProviderSnapshot): ProviderSnapshot => ({
        ...structuredClone(provider),
        error: undefined,
      });
      for (const [id, provider] of Object.entries(cached.lastSuccess ?? {})) {
        if (!isBridgeConnectionId(id)) continue;
        this.lastSuccess.set(id, success(provider));
      }
      for (const provider of providers) {
        // Until the bridge reconnects, mark restored readings as historical.
        // Keep specific provider failures so a scheduled wait cannot erase them.
        this.providers.set(
          provider.connectionId,
          provider.state === "ok" && provider.fetchedAt && (!provider.error || isBridgeNotice(provider.error))
            ? {
                ...provider,
                error: { code: "provider_error", message: bridgeUnavailableMessage },
              }
            : provider,
        );
        if (!cached.lastSuccess && provider.state === "ok" && provider.fetchedAt) {
          this.lastSuccess.set(provider.connectionId, success(provider));
        }
      }
      this.ensureBridgeProviders();
    } catch {
      // No cache is fine.
    }
  }

  private ensureBridgeProviders(): void {
    for (const row of BRIDGE_PROVIDERS) {
      if (this.providers.has(row.connectionId)) continue;
      const success = this.lastSuccess.get(row.connectionId);
      this.providers.set(
        row.connectionId,
        success ? structuredClone(success) : notConfiguredEntry(row),
      );
    }
  }

  bridgeProviders(): ProviderSnapshot[] {
    this.ensureBridgeProviders();
    return BRIDGE_PROVIDERS.map((row) => {
      if (row.id === AZURE_COST.id && (this.bridgeVersion === 1 || this.bridgeVersion === 2)) {
        return notConfiguredEntry(row);
      }
      return structuredClone(this.providers.get(row.connectionId)!);
    });
  }

  getSnapshot(): Snapshot {
    this.ensureBridgeProviders();
    if (this.bridge.isExpired()) {
      this.markUnavailable(bridgeUnavailableMessage);
    }
    const pending = this.bridge.pending();
    const providers = BRIDGE_PROVIDERS.map((row) => {
      if (row.id === AZURE_COST.id && (this.bridgeVersion === 1 || this.bridgeVersion === 2)) {
        return notConfiguredEntry(row);
      }
      const entry = this.providers.get(row.connectionId)!;
      const current = entry.refreshing === pending ? entry : { ...entry, refreshing: pending };
      if (current.state === "ok" && !current.error && isStaleSample(current, this.now())) {
        return {
          ...current,
          error: {
            code: "provider_error" as const,
            message: "The last reading is more than ten minutes old.",
          },
        };
      }
      return current;
    });
    return {
      version: 1,
      generatedAt: this.generatedAt,
      providers,
    };
  }

  async refreshAll(): Promise<{ requestId: string; deadlineAt: number }> {
    const request = this.bridge.admit();
    if (this.bridge.isExpired()) this.markUnavailable(bridgeUnavailableMessage);
    this.markPending(true);
    return request;
  }

  private markPending(pending: boolean): void {
    const state = {
      current: Object.fromEntries(this.providers),
      lastSuccess: Object.fromEntries(this.lastSuccess),
    };
    const merged = markBridgePending(state, pending);
    for (const row of BRIDGE_PROVIDERS) {
      const entry = merged.current[row.connectionId];
      if (entry) this.providers.set(row.connectionId, entry);
    }
  }

  private markUnavailable(message: string): void {
    const state = markBridgeUnavailable(
      {
        current: Object.fromEntries(this.providers),
        lastSuccess: Object.fromEntries(this.lastSuccess),
      },
      this.now(),
      message,
      this.bridgeConnected,
    );
    for (const row of BRIDGE_PROVIDERS) {
      const entry = state.current[row.connectionId];
      if (entry) this.providers.set(row.connectionId, entry);
    }
    this.generatedAt = new Date(this.now()).toISOString();
  }

  async acceptBridge(snapshot: BridgeSnapshot): Promise<void> {
    this.bridgeConnected = true;
    this.bridgeVersion = snapshot.version;
    const merged = mergeBridgeResult(
      {
        current: Object.fromEntries(this.providers),
        lastSuccess: Object.fromEntries(this.lastSuccess),
      },
      snapshot.providers,
      this.now(),
    );
    for (const row of BRIDGE_PROVIDERS) {
      const entry = merged.current[row.connectionId];
      if (entry) {
        entry.refreshing = false;
        this.providers.set(row.connectionId, entry);
      }
      const success = merged.lastSuccess[row.connectionId];
      if (success) this.lastSuccess.set(row.connectionId, success);
      else this.lastSuccess.delete(row.connectionId);
    }
    this.generatedAt = new Date(this.now()).toISOString();
    await this.deps.settings?.reconcile(this.bridgeProviders());
    await this.saveCache();
  }

  async acceptBridgeInput(
    input: unknown,
  ): Promise<{ ok: true; requestId: string | null } | { ok: false; status: number; message: string }> {
    const accepted = this.bridge.accept(input);
    if (this.bridge.isExpired()) this.markUnavailable(bridgeUnavailableMessage);
    if (!accepted.ok) return accepted;
    await this.acceptBridge(accepted.snapshot);
    return { ok: true, requestId: accepted.snapshot.requestId };
  }

  async updateAllocationEpoch(
    previous: string | null,
    epoch: string | null,
  ): Promise<"changed" | "same" | "conflict"> {
    const change = this.bridge.changeAllocationEpoch(previous, epoch);
    if (change === "changed") {
      this.providers.set(AZURE_COST.connectionId, notConfiguredEntry(AZURE_COST));
      this.lastSuccess.delete(AZURE_COST.connectionId);
      this.generatedAt = new Date(this.now()).toISOString();
      await this.saveCache();
    }
    return change;
  }

  async bridgeState(version: 1 | 2 | 3 = 3): Promise<BridgeState> {
    if (this.bridge.isExpired()) {
      this.markUnavailable(bridgeUnavailableMessage);
      await this.saveCache();
    }
    return this.bridge.state(version);
  }

  private saveCache(): Promise<void> {
    const write = async () => {
      await mkdir(this.deps.dataDir, { recursive: true });
      const file = path.join(this.deps.dataDir, "cache.json");
      const temp = `${file}.${process.pid}.${randomUUID()}.tmp`;
      const payload = {
        ...this.getSnapshot(),
        // Hide Azure cost while a legacy v1/v2 peer is serving the bridge.
        ...(this.bridgeVersion === 1 || this.bridgeVersion === 2 ? { providers: this.bridgeProviders() } : {}),
        bridgeConnected: this.bridgeConnected,
        bridgePublication: this.bridge.lastPublication(),
        bridgeVersion: this.bridgeVersion,
        allocationEpoch: this.bridge.state().allocationEpoch,
        lastSuccess: Object.fromEntries(this.lastSuccess),
      };
      await writeFile(temp, JSON.stringify(payload, null, 2), { mode: 0o600 });
      await rename(temp, file);
    };
    this.cacheWrites = this.cacheWrites.then(write, write);
    return this.cacheWrites;
  }
}
