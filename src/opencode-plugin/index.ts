import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import path from "node:path";
import {
  AZURE_COST, LEGACY_BRIDGE_PROVIDER_IDS, BRIDGE_PROVIDERS, BridgeTiming,
  bridgeProviderIds, bridgeRowsForIntegration, hasBridgeProviderSet, isAllocationEpoch,
} from "../core/bridge.ts";
import { pluginStatePath } from "../core/bridge-path.ts";
import { bridgeWaitingMessage, notConfiguredEntry } from "../core/snapshot-merge.ts";
import type {
  BridgeDescriptor,
  BridgeProviderId,
  BridgeSnapshot,
  BridgeState,
  ProviderSnapshot,
} from "../core/types.ts";
import type { AdapterContext } from "../providers/types.ts";
import type { HttpOptions, HttpResult } from "../core/http-error.ts";
import { errorEntry, fetchProvider, okEntry, toProviderError } from "./fetch.ts";
import { requestJson } from "./http.ts";
import { PluginScheduler } from "./scheduler.ts";
import type { PersistedSchedules, ScheduleReason } from "./scheduler.ts";
import { discover, fetchState, postAzureScope, postSnapshot } from "./bridge.ts";
import { resolveSelectedCredentials } from "./credentials.ts";
import type { CredentialOutcome, OpenCodeIntegration } from "./credentials.ts";
import {
  azureCostFingerprint,
  fetchAzureCostBudget,
  getAzureArmToken,
  resolveAzureCostScope,
} from "../providers/azure-cost.ts";
import type { AzureCostResolutionOptions, AzureCostScope } from "../providers/azure-cost.ts";
import { assertAdapterResult } from "../providers/validate.ts";

type Transport = (url: string, options: HttpOptions) => Promise<HttpResult>;

export type LoopDeps = {
  now?: () => number;
  discover: () => Promise<Awaited<ReturnType<typeof discover>>>;
  fetchState: (descriptor: BridgeDescriptor) => Promise<BridgeState | null>;
  post: (
    descriptor: BridgeDescriptor,
    snapshot: BridgeSnapshot,
    timeoutMs?: number,
  ) => Promise<"accepted" | "obsolete" | "failed">;
  credentials: (id: BridgeProviderId) => Promise<CredentialOutcome>;
  azureCost?: ProviderSnapshot | ((context: AdapterContext) => Promise<ProviderSnapshot>);
  azureCostFingerprint?: string;
  registerAzureScope?: (descriptor: BridgeDescriptor, previous: string | null, epoch: string | null) => Promise<boolean>;
  transport?: Transport;
  loadSchedules: () => Promise<PersistedSchedules | undefined>;
  saveSchedules: (state: PersistedSchedules) => Promise<void>;
  scheduler?: PluginScheduler;
  ownsLock?: () => Promise<boolean>;
  pollMs?: number;
  intervalMs?: number;
  maxReconnectMs?: number;
};

export type CycleResult = {
  providers: ProviderSnapshot[];
  generatedAt: string;
  fetched: BridgeProviderId[];
  cached: BridgeProviderId[];
  waiting: BridgeProviderId[];
};

type PublicationJob = {
  result: CycleResult;
  descriptor: BridgeDescriptor;
  snapshot: BridgeSnapshot;
  requestId: string | null;
  deadlineAt: number | null;
  generation: number;
  waiters: Array<(result: CycleResult | null) => void>;
};

export class BridgeLoop {
  private readonly now: () => number;
  private readonly scheduler: PluginScheduler;
  private bound: BridgeDescriptor | null = null;
  private lastState: BridgeState | null = null;
  private lastHandledRequest: string | null = null;
  private allocation: PersistedSchedules["allocation"];
  private allocationDurable = false;
  private allocationSaveFailureReported = false;
  private allocationReady = false;
  private publicationFailureReported = false;
  private publicationRetryTimer: ReturnType<typeof setTimeout> | null = null;
  private cyclePromise: Promise<CycleResult> | null = null;
  private cycleDeadlineAt = Number.POSITIVE_INFINITY;
  private cycleDeadlineTimer: ReturnType<typeof setTimeout> | null = null;
  private activeContext: AdapterContext | null = null;
  private publication: Promise<void> | null = null;
  private publicationActive = false;
  private publicationQueue: PublicationJob[] = [];
  private activePublication: PublicationJob | null = null;
  private ticking = false;
  private stopped = false;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private scheduleTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectMs = 1_000;
  private nextDiscoveryAt = 0;
  private schedulesLoaded = false;
  private activeController: AbortController | null = null;
  private generation = 0;

  constructor(private readonly deps: LoopDeps) {
    this.now = deps.now ?? Date.now;
    this.scheduler = deps.scheduler ?? new PluginScheduler();
    // Write timing as each provider settles, so a reload between provider
    // completions still sees its floor and Retry-After.
    this.scheduler.observe(() => {
      void this.saveSchedules().catch(() => undefined);
    });
  }

  start(): void {
    if (this.pollTimer !== null) return;
    this.stopped = false;
    this.pollTimer = setInterval(() => void this.tick().catch(() => undefined), this.deps.pollMs ?? BridgeTiming.statePollMs);
    this.pollTimer.unref?.();
    this.scheduleNextCycle();
    void this.tick().catch(() => undefined);
  }

  stop(): void {
    this.stopped = true;
    this.generation++;
    this.activeController?.abort();
    this.activeController = null;
    if (this.pollTimer !== null) clearInterval(this.pollTimer);
    if (this.scheduleTimer !== null) clearTimeout(this.scheduleTimer);
    if (this.cycleDeadlineTimer !== null) clearTimeout(this.cycleDeadlineTimer);
    if (this.publicationRetryTimer !== null) clearTimeout(this.publicationRetryTimer);
    this.pollTimer = null;
    this.scheduleTimer = null;
    this.cycleDeadlineTimer = null;
    this.publicationRetryTimer = null;
    this.bound = null;
    this.lastState = null;
    this.lastHandledRequest = null;
    this.schedulesLoaded = false;
    this.allocationReady = false;
    this.publicationActive = false;
    this.failQueuedPublications();
  }

  private failQueuedPublications(): void {
    const queued = this.publicationQueue.splice(0);
    for (const job of queued) for (const resolve of job.waiters) resolve(null);
    this.activePublication?.waiters.forEach((resolve) => resolve(null));
  }

  private reportPublicationFailure(error: unknown): void {
    if (this.publicationFailureReported) return;
    this.publicationFailureReported = true;
    const code = error && typeof error === "object" && "code" in error &&
      typeof (error as { code?: unknown }).code === "string"
      ? ` (${(error as { code: string }).code})`
      : "";
    console.warn(`Quota bridge publication deferred${code}; will retry on a later refresh discovery.`);
  }

  private schedulePublicationRetry(): void {
    if (this.stopped || this.publicationRetryTimer !== null) return;
    this.publicationActive = true;
    this.publicationRetryTimer = setTimeout(() => {
      this.publicationRetryTimer = null;
      if (this.stopped) return;
      this.schedulePublicationDrain();
    }, Math.max(1, this.deps.pollMs ?? BridgeTiming.statePollMs));
    this.publicationRetryTimer.unref?.();
  }

  /**
   * Poll at the earliest provider due time, capped at the normal interval.
   * A delayed first bind therefore does not push the next eligible fetch a
   * full five minutes past its own floor.
   */
  private scheduleNextCycle(): void {
    if (this.stopped || !this.bound) return;
    if (this.cycleDeadlineTimer !== null) return;
    if (this.scheduleTimer !== null) clearTimeout(this.scheduleTimer);
    const now = this.now();
    const interval = this.deps.intervalMs ?? BridgeTiming.fetchIntervalMs;
    const costEnabled = this.lastState?.version === 3 && typeof this.deps.azureCost === "function";
    const due = this.scheduler.earliestDue(now, costEnabled ? undefined : AZURE_COST.id);
    const delay = Math.max(1, Math.min(interval, due - now));
    this.scheduleTimer = setTimeout(() => {
      this.scheduleTimer = null;
      void this.trigger(null).catch(() => undefined);
    }, delay);
    this.scheduleTimer.unref?.();
  }

  boundServerId(): string | null {
    return this.bound?.serverId ?? null;
  }

  private async stillOwnsLock(): Promise<boolean> {
    if (!this.deps.ownsLock || await this.deps.ownsLock()) return true;
    this.stop();
    return false;
  }

  /** One discovery pass; healthy it runs every second. */
  async tick(): Promise<void> {
    if (this.stopped || this.ticking) return;
    if (this.now() < this.nextDiscoveryAt) return;
    this.ticking = true;
    const startedAt = this.now();
    const generation = this.generation;
    try {
      if (this.deps.ownsLock && !await this.stillOwnsLock()) return;
      const discovery = await this.deps.discover();
      if (this.stopped || generation !== this.generation) return;
      if (discovery.kind !== "bound") {
        this.bound = null;
        this.lastState = null;
        this.reconnectMs = Math.min(
          this.reconnectMs * 2,
          this.deps.maxReconnectMs ?? BridgeTiming.fetchIntervalMs,
        );
        this.nextDiscoveryAt = this.now() + this.reconnectMs;
        return;
      }
      this.reconnectMs = 1_000;
      this.nextDiscoveryAt = startedAt + (this.deps.pollMs ?? BridgeTiming.statePollMs);
      // A service restart drops the endpoint and later reappears with the same
      // server id; that is still a new binding for this loop.
      const firstBind = this.bound === null ||
        !this.schedulesLoaded ||
        this.bound.serverId !== discovery.descriptor.serverId ||
        this.bound.token !== discovery.descriptor.token ||
        this.bound.protocol !== discovery.descriptor.protocol;
      if (firstBind) {
        const schedules = await this.deps.loadSchedules();
        if (this.stopped || generation !== this.generation) return;
        this.generation++;
        this.failQueuedPublications();
        this.activeController?.abort();
        this.cyclePromise = null;
        this.scheduler.reset();
        this.scheduler.importState(schedules);
        this.scheduler.clampNextAllowed(BridgeTiming.fetchIntervalMs);
        this.prepareAllocation(
          discovery.state.version,
          schedules?.allocation,
          schedules?.allocationRecovery === true,
        );
        this.schedulesLoaded = true;
        this.lastHandledRequest = null;
        this.allocationReady = false;
      }
      this.bound = discovery.descriptor;
      this.lastState = discovery.state;
      const desiredEpoch = this.allocation?.epoch ?? null;
      let serviceEpoch = discovery.state.allocationEpoch ?? null;
      const checkingScope = discovery.state.version === 3 &&
        (serviceEpoch !== desiredEpoch || !this.allocationDurable);
      const initializing = !this.allocationReady;
      if (checkingScope && this.deps.registerAzureScope) {
        this.allocationReady = false;
        const activeGeneration = this.generation;
        const stillOwned = async (): Promise<boolean> =>
          !this.stopped && activeGeneration === this.generation &&
          (!this.deps.ownsLock || await this.stillOwnsLock()) &&
          !this.stopped && activeGeneration === this.generation;
        // Clear a previously exposed scope before any persistence attempt.
        // This prevents stale caps remaining visible if saving the new epoch
        // fails; the new epoch is never registered before its marker is
        // durably stored and verified.
        if (serviceEpoch !== null && serviceEpoch !== desiredEpoch) {
          if (!await stillOwned()) return;
          if (!await this.deps.registerAzureScope(discovery.descriptor, serviceEpoch, null)) return;
          if (!await stillOwned()) return;
          serviceEpoch = null;
          this.lastHandledRequest = null;
        }
        if (!this.allocationDurable) {
          if (!await stillOwned()) return;
          try {
            await this.saveSchedules();
          } catch (error) {
            if (await stillOwned()) this.reportAllocationSaveFailure(error);
            return;
          }
          if (!await stillOwned()) return;
          this.allocationDurable = true;
          this.allocationSaveFailureReported = false;
        }
        if (serviceEpoch !== desiredEpoch) {
          if (!await stillOwned()) return;
          if (!await this.deps.registerAzureScope(discovery.descriptor, serviceEpoch, desiredEpoch)) return;
          if (!await stillOwned()) return;
          this.lastHandledRequest = null;
        }
      }
      this.allocationReady = true;
      if (
        discovery.state.refreshRequested &&
        discovery.state.requestId &&
        discovery.state.requestId !== this.lastHandledRequest
      ) {
        this.lastHandledRequest = discovery.state.requestId;
        // Discovery keeps its one-second cadence while provider work runs.
        void this.trigger(discovery.state.requestId, discovery.descriptor, discovery.state).catch(
          () => undefined,
        );
      } else if (firstBind || initializing || checkingScope) {
        void this.trigger(null).catch(() => undefined);
      }
    } finally {
      this.ticking = false;
    }
  }

  private prepareAllocation(
    version: 1 | 2 | 3,
    previous: PersistedSchedules["allocation"],
    recovery = false,
  ): void {
    this.allocation = previous;
    const sameScope = previous?.fingerprint === this.deps.azureCostFingerprint;
    this.allocationDurable = version !== 3 || sameScope;
    this.allocationSaveFailureReported = false;
    if (version !== 3) return;
    if (sameScope) {
      // A marker written without its matching scheduler file (crash between
      // two atomic writes, or a legacy peer update) needs the one-time scope
      // recovery: clear failure backoff but keep Retry-After and the epoch.
      if (recovery) this.scheduler.allocationScopeChanged();
      return;
    }
    const fingerprint = this.deps.azureCostFingerprint;
    this.allocation = fingerprint ? { fingerprint, epoch: randomUUID() } : undefined;
    this.allocationDurable = false;
    this.scheduler.allocationScopeChanged();
  }

  private reportAllocationSaveFailure(error: unknown): void {
    if (this.allocationSaveFailureReported) return;
    this.allocationSaveFailureReported = true;
    const code = error && typeof error === "object" && "code" in error &&
      typeof (error as { code?: unknown }).code === "string"
      ? ` (${(error as { code: string }).code})`
      : "";
    console.warn(`Azure scope could not be saved${code}; will retry on a later refresh discovery.`);
  }

  private saveSchedules(): Promise<void> {
    return this.deps.saveSchedules({ ...this.scheduler.exportState(), allocation: this.allocation });
  }

  /** Startup, timer, credential event and manual requests all end here. */
  async trigger(
    requestId: string | null,
    descriptor = this.bound,
    state = this.lastState,
    reason: ScheduleReason = requestId ? "manual" : "poll",
  ): Promise<CycleResult | null> {
    if (this.stopped || !descriptor) return null;
    const version = state?.version ?? (descriptor.protocols?.includes(3) ? 3 : 1);
    if (version === 3 && this.deps.registerAzureScope && !this.allocationReady) return null;
    const generation = this.generation;
    if (this.deps.ownsLock && !await this.stillOwnsLock()) return null;
    if (this.stopped || generation !== this.generation) return null;
    const result = await this.runCycle(version, reason, requestId ? state?.deadlineAt ?? null : null);
    if (this.stopped || generation !== this.generation) return null;
    const snapshot: BridgeSnapshot = {
      version,
      serverId: descriptor.serverId,
      requestId,
      generatedAt: result.generatedAt,
      providers: result.providers,
      ...(version === 3 ? { allocationEpoch: this.allocation?.epoch ?? null } : {}),
    };
    return await new Promise<CycleResult | null>((resolve) => {
      this.queuePublication({
        result,
        descriptor,
        snapshot,
        requestId,
        deadlineAt: requestId ? state?.deadlineAt ?? null : null,
        generation,
        waiters: [resolve],
      });
    });
  }

  /** Manual acknowledgements preempt unstarted autonomous work and share a result. */
  private queuePublication(job: PublicationJob): void {
    if (this.stopped) {
      for (const resolve of job.waiters) resolve(null);
      return;
    }
    const manual = job.requestId !== null;
    const active = this.activePublication;
    if (active && active.result === job.result) {
      if (!manual || active.requestId === job.requestId) {
        active.waiters.push(...job.waiters);
        return;
      }
    }
    if (manual) {
      const same = this.publicationQueue.find(
        (queued) => queued.result === job.result && queued.requestId === job.requestId,
      );
      if (same) {
        same.waiters.push(...job.waiters);
        return;
      }
      const autonomous = this.publicationQueue.findIndex(
        (queued) => queued.result === job.result && queued.requestId === null,
      );
      if (autonomous !== -1) {
        const [superseded] = this.publicationQueue.splice(autonomous, 1);
        job.waiters.push(...superseded.waiters);
      }
      let insertion = this.publicationQueue.findIndex((queued) => queued.requestId === null);
      if (insertion === -1) insertion = this.publicationQueue.length;
      this.publicationQueue.splice(insertion, 0, job);
    } else {
      const same = this.publicationQueue.find((queued) => queued.result === job.result);
      if (same) {
        same.waiters.push(...job.waiters);
        return;
      }
      this.publicationQueue.push(job);
    }
    this.schedulePublicationDrain();
  }

  private schedulePublicationDrain(): void {
    if (this.publication) return;
    const drain = Promise.resolve()
      .then(() => this.drainPublications())
      .catch((error: unknown) => {
        if (this.stopped) return;
        this.reportPublicationFailure(error);
        const pending = this.publicationQueue.splice(0);
        for (const job of pending) {
          if (job.requestId && this.lastHandledRequest === job.requestId) this.lastHandledRequest = null;
          for (const resolve of job.waiters) resolve(job.result);
        }
      })
      .finally(() => {
        if (this.publication === drain) this.publication = null;
        if (!this.stopped && this.publicationQueue.length > 0) {
          this.publicationActive = true;
          if (this.publicationRetryTimer === null) this.schedulePublicationDrain();
          else this.scheduleNextCycle();
        } else {
          this.publicationActive = false;
          this.scheduleNextCycle();
        }
      });
    this.publication = drain;
    this.publicationActive = true;
  }

  private async drainPublications(): Promise<void> {
    while (!this.stopped && this.publicationQueue.length > 0) {
      const job = this.publicationQueue.shift()!;
      if (job.generation !== this.generation) {
        for (const resolve of job.waiters) resolve(null);
        continue;
      }
      this.activePublication = job;
      let outcome: CycleResult | null = null;
      let retrying = false;
      try {
        if (this.deps.ownsLock) {
          let owned = false;
          try {
            owned = await this.stillOwnsLock();
          } catch (error) {
            // An unreadable lock is not proof that ownership was lost.
            // Preserve this job and every queued job in order, retry later.
            this.reportPublicationFailure(error);
            this.publicationQueue.unshift(job);
            this.schedulePublicationRetry();
            retrying = true;
            break;
          }
          if (!owned) continue;
        }
        if (this.stopped || job.generation !== this.generation) continue;
        let timeoutMs: number | undefined;
        if (job.requestId !== null && job.deadlineAt !== null) {
          const remaining = Math.floor(job.deadlineAt - this.now());
          if (remaining <= 0) continue;
          timeoutMs = Math.min(BridgeTiming.publicationAllowanceMs, remaining);
        }
        let posted: "accepted" | "obsolete" | "failed";
        try {
          posted = await this.deps.post(job.descriptor, job.snapshot, timeoutMs);
        } catch {
          posted = "failed";
        }
        if (this.stopped || job.generation !== this.generation) continue;
        if (posted === "accepted") {
          this.publicationFailureReported = false;
        }
        if (job.requestId && posted === "failed" && this.lastHandledRequest === job.requestId) {
          // Let the next one-second discovery retry the same pending request with
          // the cached complete result.
          this.lastHandledRequest = null;
        }
        outcome = job.result;
      } finally {
        this.activePublication = null;
        if (!retrying) {
          if (this.publicationQueue.length === 0) {
            this.publicationActive = false;
            this.scheduleNextCycle();
          }
          for (const resolve of job.waiters) resolve(outcome);
        }
      }
    }
  }

  private tightenCycle(requestDeadline: number | null): void {
    if (requestDeadline === null) return;
    const deadline = Math.min(this.cycleDeadlineAt, requestDeadline - BridgeTiming.publicationAllowanceMs);
    if (deadline >= this.cycleDeadlineAt) return;
    this.cycleDeadlineAt = deadline;
    if (this.activeContext) this.activeContext.deadlineAt = deadline;
    if (this.cycleDeadlineTimer !== null) clearTimeout(this.cycleDeadlineTimer);
    const controller = this.activeController;
    if (!controller) return;
    if (this.now() >= deadline) {
      controller.abort();
      return;
    }
    this.cycleDeadlineTimer = setTimeout(() => {
      this.cycleDeadlineTimer = null;
      controller.abort();
    }, deadline - this.now());
    this.cycleDeadlineTimer.unref?.();
  }

  private runCycle(version: 1 | 2 | 3, reason: ScheduleReason, requestDeadline: number | null): Promise<CycleResult> {
    if (this.cyclePromise) {
      this.tightenCycle(requestDeadline);
      return this.cyclePromise;
    }
    const work = this.cycle(version, reason, requestDeadline).finally(() => {
      if (this.cyclePromise === work) this.cyclePromise = null;
    });
    this.cyclePromise = work;
    return work;
  }

  private async cycle(version: 1 | 2 | 3, reason: ScheduleReason, requestDeadline: number | null): Promise<CycleResult> {
    const startedAt = this.now();
    this.cycleDeadlineAt = Math.min(
      startedAt + BridgeTiming.fetchTimeoutMs,
      requestDeadline === null ? Infinity : requestDeadline - BridgeTiming.publicationAllowanceMs,
    );
    if (this.cycleDeadlineTimer !== null) clearTimeout(this.cycleDeadlineTimer);
    const controller = new AbortController();
    this.activeController = controller;
    const expired = new Promise<void>((resolve) => {
      controller.signal.addEventListener("abort", () => resolve(), { once: true });
    });
    const fetched: BridgeProviderId[] = [];
    const cached: BridgeProviderId[] = [];
    const waiting: BridgeProviderId[] = [];
    try {
      const context: AdapterContext = {
        now: this.now,
        requestJson: this.deps.transport ?? requestJson,
        dataDir: "",
        deadlineAt: this.cycleDeadlineAt,
        signal: controller.signal,
      };
      this.activeContext = context;
      this.cycleDeadlineTimer = setTimeout(() => {
        this.cycleDeadlineTimer = null;
        controller.abort();
      }, Math.max(0, this.cycleDeadlineAt - startedAt));
      this.cycleDeadlineTimer.unref?.();
      const providers = await Promise.all(
        BRIDGE_PROVIDERS.filter((row) => bridgeProviderIds(version).includes(row.id)).map(async (row) => {
          const azureCost = this.deps.azureCost;
          if (row.id === AZURE_COST.id && typeof azureCost !== "function") {
            // Local CLI/setup status is not an Azure request and cannot be
            // delayed by, or clear, a Retry-After from a previous attempt.
            return azureCost ?? notConfiguredEntry(row);
          }
          const minimum = this.lastState?.providerMinimums?.[row.id] ?? BridgeTiming.fetchIntervalMs;
            const joined = this.scheduler.isInFlight(row.id);
            const timeout = () => errorEntry(row, {
              code: "timeout",
              message: "The operation timed out.",
            });
            const work = this.scheduler.run(
            row.id,
            minimum,
            this.now,
            () => {
              if (this.now() >= this.cycleDeadlineAt || controller.signal.aborted) return Promise.resolve(timeout());
              const fetch = async () => {
                if (row.id === AZURE_COST.id && typeof azureCost === "function") return azureCost(context);
                const outcome = await this.deps.credentials(row.id);
                if (controller.signal.aborted || this.now() >= this.cycleDeadlineAt) return timeout();
                return fetchProvider(row, outcome, context);
              };
              return Promise.race([
                fetch().catch(() => errorEntry(row, { code: "provider_error", message: "The provider request failed." })),
                expired.then(timeout),
              ]);
            },
              { reason },
            );
            const decision = joined
              ? await Promise.race([
                  work,
                  expired.then(() => ({ entry: timeout(), joined: true, fetched: false })),
                ])
              : await work;
          if (!decision) {
            waiting.push(row.id);
            return errorEntry(row, {
              code: "provider_error",
                message: bridgeWaitingMessage,
            });
          }
          if (decision.joined || !decision.fetched) cached.push(row.id);
          else fetched.push(row.id);
          return decision.entry;
        }),
      );
      const result = {
        providers,
        generatedAt: new Date(this.now()).toISOString(),
        fetched,
        cached,
        waiting,
      };
      if (!this.stopped && this.activeController === controller) void this.saveSchedules().catch(() => undefined);
      return result;
    } finally {
      if (this.activeController === controller) {
        if (this.cycleDeadlineTimer !== null) clearTimeout(this.cycleDeadlineTimer);
        this.cycleDeadlineTimer = null;
        this.activeController = null;
        this.activeContext = null;
        this.cycleDeadlineAt = Number.POSITIVE_INFINITY;
      }
      controller.abort();
    }
  }

  /** Clear the failure state an auth rejection caused, then run one cycle. */
  async credentialEvent(ids?: readonly BridgeProviderId[]): Promise<void> {
    if (ids) {
      for (const id of ids) this.scheduler.credentialChanged(id);
    }
    await this.trigger(null, this.bound, this.lastState, "event");
  }

  /** Let queued timing writes finish before the coordinator releases its lock. */
  async flush(): Promise<void> {
    try {
      await this.saveSchedules();
    } catch {
      // Best effort; a reload restores the last completed write.
    }
  }
}

type LockFile = {
  version: 1;
  serverId: string;
  pid: number;
  token: string;
  heartbeatAt: number;
  providers: string[];
};

const isLockFile = (value: unknown): value is LockFile => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const lock = value as Record<string, unknown>;
  return (
    lock.version === 1 &&
    typeof lock.serverId === "string" &&
    Number.isSafeInteger(lock.pid) && (lock.pid as number) > 0 &&
    typeof lock.token === "string" &&
    typeof lock.heartbeatAt === "number" &&
    hasBridgeProviderSet(lock.providers, 1)
  );
};

const processAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
};

type LockOptions = {
  env?: NodeJS.ProcessEnv;
  home?: string;
  now?: () => number;
};

const lockPath = (serverId: string, env?: NodeJS.ProcessEnv, home?: string): string =>
  pluginStatePath(serverId, env, home).replace(/\.json$/, ".lock");

type CoordinatorLock = {
  token: string;
  owns: () => Promise<boolean>;
  beat: () => Promise<void>;
  release: () => Promise<void>;
};

// The kernel serializes short lock-file mutations and releases the guard if a
// claimant dies. A local port collision just defers acquisition to the next poll.
const withLockGuard = async <T>(file: string, action: () => Promise<T>): Promise<T | null> => {
  const port = 49_152 + (createHash("sha256").update(file).digest().readUInt16BE() % 16_384);
  const guard = createServer((socket) => socket.destroy());
  const listening = await new Promise<boolean>((resolve) => {
    guard.once("error", () => resolve(false));
    guard.listen({ host: "127.0.0.1", port, exclusive: true }, () => resolve(true));
  });
  if (!listening) return null;
  try {
    return await action();
  } finally {
    await new Promise<void>((resolve) => guard.close(() => resolve()));
  }
};

export const acquireLock = async (
  serverId: string,
  options: LockOptions = {},
): Promise<CoordinatorLock | null> => {
  const now = options.now ?? Date.now;
  const file = lockPath(serverId, options.env, options.home);
  await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  const token = randomUUID();
  const read = async (): Promise<unknown> => {
    try {
      return JSON.parse(await readFile(file, "utf8")) as unknown;
    } catch (error) {
      if (error instanceof SyntaxError || (error as NodeJS.ErrnoException).code === "ENOENT") {
        return null;
      }
      throw error;
    }
  };
  const write = async (): Promise<void> => {
    const temp = `${file}.${token}.tmp`;
    try {
      await writeFile(temp, JSON.stringify({
        version: 1,
        serverId,
        pid: process.pid,
        token,
        heartbeatAt: now(),
        providers: [...LEGACY_BRIDGE_PROVIDER_IDS],
      } satisfies LockFile), { mode: 0o600 });
      await rename(temp, file);
    } finally {
      await unlink(temp).catch(() => undefined);
    }
  };
  const owns = async (): Promise<boolean> => {
    const existing = await read();
    return isLockFile(existing) && existing.serverId === serverId && existing.token === token;
  };
  const acquired = await withLockGuard(file, async () => {
    const existing = await read();
    if (isLockFile(existing) && existing.serverId === serverId && processAlive(existing.pid)) {
      return false;
    }
    await write();
    return true;
  });
  if (!acquired) return null;
  return {
    token,
    owns,
    beat: async () => {
      await withLockGuard(file, async () => {
        if (await owns()) await write();
      });
    },
    release: async () => {
      while (await owns()) {
        const released = await withLockGuard(file, async () => {
          if (await owns()) await unlink(file);
          return true;
        });
        if (released) return;
        await new Promise<void>((resolve) => setTimeout(resolve, 50).unref());
      }
    },
  };
};

const writePluginState = async (file: string, state: unknown): Promise<void> => {
  await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  const temp = `${file}.${process.pid}.${randomUUID()}.tmp`;
  await writeFile(temp, JSON.stringify(state, null, 2), { mode: 0o600 });
  await rename(temp, file);
};

const allocationStatePath = (serverId: string): string =>
  pluginStatePath(serverId).replace(/\.json$/, ".azure-scope");

const readSchedule = async (serverId: string): Promise<PersistedSchedules | undefined> => {
  let timing: PersistedSchedules | undefined;
  let timingHasLink = false;
  let timingLink: unknown;
  let allocation: PersistedSchedules["allocation"];
  try {
    const parsed = JSON.parse(await readFile(pluginStatePath(serverId), "utf8")) as PersistedSchedules & {
      allocationEpoch?: unknown;
    };
    if (parsed?.version === 1) {
      timing = parsed;
      timingHasLink = Object.prototype.hasOwnProperty.call(parsed, "allocationEpoch");
      timingLink = parsed.allocationEpoch;
    }
  } catch {
    // Timing files are best effort.
  }
  try {
    // Released v1 peers rewrite the timing file. Keep the Azure scope marker
    // separate so an unchanged allocation can recover after staggered upgrades.
    const saved = JSON.parse(await readFile(allocationStatePath(serverId), "utf8")) as PersistedSchedules["allocation"];
    if (saved && /^[0-9a-f]{64}$/.test(saved.fingerprint) && typeof saved.epoch === "string" &&
        isAllocationEpoch(saved.epoch)) allocation = saved;
  } catch {
    // There is no established scope until it is verified.
  }
  const markerEpoch = allocation?.epoch ?? null;
  const recovery = timing !== undefined && (!timingHasLink || timingLink !== markerEpoch);
  if (!timing && !allocation) return undefined;
  return {
    version: 1,
    providers: timing?.providers ?? {},
    ...(allocation ? { allocation } : {}),
    ...(recovery ? { allocationRecovery: true } : {}),
  };
};

type PluginContext = {
  options?: Record<string, unknown>;
  integration?: OpenCodeIntegration;
  event?: {
    subscribe(options: {
      types: ("credential.updated" | "credential.switched")[];
      signal: AbortSignal;
    }): AsyncIterable<{ data?: { integrationID?: string } }>;
  };
};

const optionString = (value: unknown): string | undefined =>
  typeof value === "string" && value.length > 0 ? value : undefined;

export const createLoop = async (
  context: PluginContext,
  lock?: CoordinatorLock,
  costResolution: AzureCostResolutionOptions = {},
): Promise<BridgeLoop> => {
  const preferred = optionString(context.options?.bridgeServerId);
  let serverId: string | null = null;
  let scheduleWrites = Promise.resolve();
  let persistedEpoch: string | undefined;
  let azureCost: LoopDeps["azureCost"];
  let azureCostScopeFingerprint: string | undefined;
  try {
    const resolved = await resolveAzureCostScope(costResolution);
    if (resolved.kind === "ready") {
      const scope: AzureCostScope = resolved.scope;
      azureCostScopeFingerprint = azureCostFingerprint(scope.subscriptionId);
      const { run, platform } = costResolution;
      const getToken = run || platform
        ? (targetScope: AzureCostScope, context: AdapterContext) =>
            getAzureArmToken(targetScope, context, run, platform)
        : undefined;
      azureCost = async (adapterContext) => {
        try {
          const result = await fetchAzureCostBudget(scope, adapterContext, getToken);
          assertAdapterResult(result);
          return okEntry(AZURE_COST, result, adapterContext.now());
        } catch (error) {
          return errorEntry(AZURE_COST, toProviderError(error));
        }
      };
    } else {
      azureCost = errorEntry(AZURE_COST, toProviderError(resolved.error));
    }
  } catch (error) {
    azureCost = errorEntry(AZURE_COST, toProviderError(error));
  }
  return new BridgeLoop({
    ownsLock: lock?.owns,
    discover: async () => {
      const result = await discover(preferred ?? serverId ?? undefined);
      if (result.kind === "bound") serverId = result.descriptor.serverId;
      return result;
    },
    fetchState: (descriptor) => fetchState(descriptor),
    post: (descriptor, snapshot, timeoutMs) => postSnapshot(descriptor, snapshot, timeoutMs),
    azureCost,
    azureCostFingerprint: azureCostScopeFingerprint,
    registerAzureScope: postAzureScope,
    credentials: async (id) => {
      if (!context.integration) {
        return {
          ok: false,
          state: "unconfigured",
          code: "not_configured",
          message: "OpenCode did not report this credential.",
        };
      }
      const row = BRIDGE_PROVIDERS.find((entry) => entry.id === id);
      if (!row) {
        return {
          ok: false,
          state: "unconfigured",
          code: "not_configured",
          message: "OpenCode did not report this credential.",
        };
      }
      const map = await resolveSelectedCredentials(context.integration, Date.now, [row]);
      return (
        map.get(id) ?? {
          ok: false,
          state: "unconfigured",
          code: "not_configured",
          message: "OpenCode did not report this credential.",
        }
      );
    },
    loadSchedules: async () => {
      const saved = serverId ? await readSchedule(serverId) : undefined;
      persistedEpoch = saved?.allocation?.epoch;
      return saved;
    },
    saveSchedules: (state) => {
      const bound = serverId;
      const write = async () => {
        if (bound && (!lock || await lock.owns())) {
          const { allocation, allocationRecovery: _recovery, ...timing } = state;
          // Write scheduler timing with its linked Azure scope epoch first, then publish
          // the scope marker last. The save resolves only after both files
          // are durable; a crash between writes leaves a detectable mismatch
          // and the marker is never ahead of its scope recovery state.
          await writePluginState(pluginStatePath(bound), {
            ...timing,
            allocationEpoch: allocation?.epoch ?? null,
          });
          if (allocation?.epoch !== persistedEpoch) {
            await writePluginState(allocationStatePath(bound), allocation ?? null);
            persistedEpoch = allocation?.epoch;
          }
        }
      };
      scheduleWrites = scheduleWrites.then(write, write);
      return scheduleWrites;
    },
  });
};

const PLUGIN_ID = "openchamber.quota-display";

const plugin = {
  id: PLUGIN_ID,
  async setup(ctx: PluginContext): Promise<(() => void) | void> {
    let serverId = optionString(ctx.options?.bridgeServerId);
    let stopped = false;
    let finding = false;
    let lock: Awaited<ReturnType<typeof acquireLock>> = null;
    let loop: BridgeLoop | null = null;
    const lifecycle = new AbortController();
    const find = async (): Promise<void> => {
      if (stopped || finding) return;
      finding = true;
      try {
        if (lock && await lock.owns()) return;
        loop?.stop();
        lock = null;
        const discovery = await discover(serverId);
        if (stopped || discovery.kind !== "bound") return;
        serverId = discovery.descriptor.serverId;
        const acquired = await acquireLock(serverId);
        if (!acquired) return;
        if (stopped) {
          await acquired.release();
          return;
        }
        lock = acquired;
        const created = await createLoop(
          { ...ctx, options: { ...ctx.options, bridgeServerId: serverId } },
          lock,
          { signal: lifecycle.signal },
        );
        if (stopped) return;
        loop = created;
        loop.start();
      } finally {
        finding = false;
      }
    };
    void find().catch(() => undefined);
    const timer = setInterval(() => void find().catch(() => undefined), 1_000);
    const beat = setInterval(() => void lock?.beat().catch(() => undefined), 5_000);
    timer.unref?.();
    beat.unref?.();
    const events = new AbortController();
    const refreshCredentials = (ids: readonly BridgeProviderId[]): void => {
      void loop?.credentialEvent(ids).catch(() => undefined);
    };
    if (ctx.event) {
      const stream = ctx.event;
      void (async () => {
        for await (const event of stream.subscribe({
          types: ["credential.updated", "credential.switched"],
          signal: events.signal,
        })) {
          const rows = bridgeRowsForIntegration(event.data?.integrationID ?? "");
          if (rows.length > 0) refreshCredentials(rows.map((row) => row.id));
        }
      })().catch(() => undefined);
    }
    return () => {
      stopped = true;
      lifecycle.abort();
      events.abort();
      clearInterval(timer);
      clearInterval(beat);
      loop?.stop();
      const flushed = loop?.flush() ?? Promise.resolve();
      void flushed
        .finally(() => lock?.release())
        .catch(() => undefined);
    };
  },
};

export default plugin;
