import {
  AZURE_COST, POLLED_PROVIDER_IDS, RETRY_WAIT_MAX_MS, backoffMs,
  providerEventMinIntervalMs, providerFetchIntervalMs,
} from "../core/bridge.ts";
import type { BridgeProviderId, ProviderSnapshot } from "../core/types.ts";

export type PersistedSchedule = {
  lastAttemptAt: number | null;
  nextAllowedAt: number;
  retryAt: number | null;
  failures: number;
};

export type PersistedSchedules = {
  version: 1;
  providers: Partial<Record<BridgeProviderId, PersistedSchedule>>;
  allocation?: { fingerprint: string; epoch: string };
  /** In-memory restart hint; timing writer stores a linked allocationEpoch. */
  allocationRecovery?: boolean;
};

export type ScheduleReason = "poll" | "manual" | "event";

const emptySchedule = (): PersistedSchedule => ({
  lastAttemptAt: null,
  nextAllowedAt: 0,
  retryAt: null,
  failures: 0,
});

const eventFloorMs = (id: string): number =>
  providerEventMinIntervalMs(id as BridgeProviderId);

/** Azure cost keeps its four-hour scheduled interval even if a peer announces less. */
const effectiveMinimumMs = (id: string, requestedMs: number): number =>
  id === AZURE_COST.id
    ? Math.max(requestedMs, providerFetchIntervalMs(AZURE_COST.id))
    : requestedMs;

/**
 * One decision function for startup, timer, credential-event and manual
 * triggers: join running work, fetch when eligible, otherwise reuse the
 * in-memory outcome. Manual/event refreshes bypass the poll wait and failure
 * backoff but keep the provider-specific floor (30 seconds; 15 minutes for
 * Azure cost) and always honor Retry-After. Only fetch failures back off, from
 * one to fifteen minutes; an auth failure never escalates, and a credential
 * change clears it except for Azure's preserved Retry-After.
 */
export class PluginScheduler {
  private readonly schedules = new Map<string, PersistedSchedule>();
  private readonly inFlight = new Map<string, Promise<ProviderSnapshot>>();
  private readonly results = new Map<string, ProviderSnapshot>();
  private observer: (() => void) | null = null;

  /** Persist timing changes as they happen so a reload cannot bypass them. */
  observe(observer: () => void): void {
    this.observer = observer;
  }

  private changed(): void {
    this.observer?.();
  }

  private schedule(id: string): PersistedSchedule {
    const current = this.schedules.get(id);
    if (current) return current;
    const next = emptySchedule();
    this.schedules.set(id, next);
    return next;
  }

  exportState(): PersistedSchedules {
    const providers: Partial<Record<BridgeProviderId, PersistedSchedule>> = {};
    for (const [id, state] of this.schedules) {
      providers[id as BridgeProviderId] = {
        lastAttemptAt: state.lastAttemptAt,
        nextAllowedAt: state.nextAllowedAt,
        retryAt: state.retryAt,
        failures: state.failures,
      };
    }
    return { version: 1, providers };
  }

  importState(state: PersistedSchedules | undefined): void {
    if (!state || state.version !== 1 || !state.providers) return;
    for (const [id, value] of Object.entries(state.providers)) {
      if (!value || typeof value !== "object") continue;
      const lastAttemptAt =
        typeof value.lastAttemptAt === "number" && Number.isFinite(value.lastAttemptAt)
          ? value.lastAttemptAt
          : null;
      const nextAllowedAt =
        typeof value.nextAllowedAt === "number" && Number.isFinite(value.nextAllowedAt)
          ? value.nextAllowedAt
          : 0;
      const retryAt =
        typeof value.retryAt === "number" && Number.isFinite(value.retryAt) ? value.retryAt : null;
      const failures =
        typeof value.failures === "number" && Number.isFinite(value.failures) && value.failures > 0
          ? Math.floor(value.failures)
          : 0;
      this.schedules.set(id, { lastAttemptAt, nextAllowedAt, retryAt, failures });
    }
  }

  clampNextAllowed(minimumMs?: number): void {
    for (const [id, state] of this.schedules) {
      if (state.lastAttemptAt === null) continue;
      const requested = minimumMs ?? providerFetchIntervalMs(id as BridgeProviderId);
      const minimum = effectiveMinimumMs(id, requested);
      const ceiling = state.lastAttemptAt + Math.max(minimum, backoffMs(state.failures));
      if (state.nextAllowedAt > ceiling) state.nextAllowedAt = ceiling;
    }
  }

  /** Earliest time any declared provider may attempt another fetch. */
  earliestDue(now: number, excluded?: BridgeProviderId): number {
    let earliest = Number.POSITIVE_INFINITY;
    for (const id of POLLED_PROVIDER_IDS) {
      if (id === excluded) continue;
      const state = this.schedule(id);
      const due = Math.max(
        state.nextAllowedAt,
        state.retryAt ?? 0,
        state.lastAttemptAt === null ? now : 0,
      );
      earliest = Math.min(earliest, due);
    }
    return Number.isFinite(earliest) ? earliest : now;
  }

  allocationScopeChanged(): void {
    const id = AZURE_COST.id;
    const state = this.schedule(id);
    this.results.delete(id);
    state.failures = 0;
    state.nextAllowedAt = state.lastAttemptAt === null
      ? 0
      : state.lastAttemptAt + eventFloorMs(id);
  }

  eligible(id: string, now: number, reason: ScheduleReason): boolean {
    const state = this.schedule(id);
    if (state.retryAt !== null && now < state.retryAt) return false;
    if (reason !== "poll") {
      return state.lastAttemptAt === null || now >= state.lastAttemptAt + eventFloorMs(id);
    }
    return state.nextAllowedAt <= now;
  }

  /** A credential change removes the cause of an auth failure. */
  credentialChanged(id: BridgeProviderId): void {
    const state = this.schedule(id);
    state.failures = 0;
    // Azure cost has no OpenCode credential event, but if one is sent it must
    // not discard a server throttle; Retry-After still guards all triggers.
    if (id !== AZURE_COST.id) state.retryAt = null;
    state.nextAllowedAt =
      state.lastAttemptAt === null
        ? 0
        : Math.min(state.nextAllowedAt, state.lastAttemptAt + eventFloorMs(id));
    this.changed();
  }

  result(id: string): ProviderSnapshot | undefined {
    const entry = this.results.get(id);
    return entry ? structuredClone(entry) : undefined;
  }

  complete(id: string, entry: ProviderSnapshot, now: number, minimumMs: number): void {
    const minimum = effectiveMinimumMs(id, minimumMs);
    this.results.set(id, structuredClone(entry));
    const state = this.schedule(id);
    if (entry.state !== "error" || entry.error?.code === "auth") {
      // An auth rejection is not a fetch failure: waiting cannot fix it and
      // only a credential change can, so keep the normal cadence.
      state.failures = 0;
      state.nextAllowedAt = now + minimum;
      const retryAt = entry.error?.retryAt ? Date.parse(entry.error.retryAt) : NaN;
      state.retryAt = Number.isFinite(retryAt) && retryAt > now ? Math.min(retryAt, now + RETRY_WAIT_MAX_MS) : null;
      this.changed();
      return;
    }
    state.failures += 1;
    // A 429/error without Retry-After keeps the bounded 1–15 minute backoff
    // calculation, bounded below by the provider's scheduled interval.
    state.nextAllowedAt = now + Math.max(minimum, backoffMs(state.failures));
    const retryAt = entry.error?.retryAt ? Date.parse(entry.error.retryAt) : NaN;
    if (Number.isFinite(retryAt) && retryAt > now) {
      state.retryAt = Math.min(retryAt, now + RETRY_WAIT_MAX_MS);
    }
    this.changed();
  }

  async run(
    id: string,
    minimumMs: number,
    now: () => number,
    task: () => Promise<ProviderSnapshot>,
    options: { reason?: ScheduleReason } = {},
  ): Promise<{ entry: ProviderSnapshot; joined: boolean; fetched: boolean } | null> {
    const running = this.inFlight.get(id);
    if (running) {
      return { entry: await running, joined: true, fetched: false };
    }
    const current = now();
    const reason = options.reason ?? "poll";
    const effectiveMinimum = effectiveMinimumMs(id, minimumMs);
    const eventFloor = eventFloorMs(id);
    if (reason === "poll") {
      const state = this.schedule(id);
      if (state.lastAttemptAt !== null) {
        const ceiling = state.lastAttemptAt + Math.max(effectiveMinimum, backoffMs(state.failures));
        if (state.nextAllowedAt > ceiling) state.nextAllowedAt = ceiling;
      }
    } else {
      // A manual or credential-event attempt bypasses the failure backoff,
      // but the provider-specific floor still defers it. Schedule the next
      // poll right after that floor instead of leaving the backed-off wait.
      const state = this.schedule(id);
      if (state.lastAttemptAt !== null) {
        const ceiling = state.lastAttemptAt + eventFloor;
        if (state.nextAllowedAt > ceiling) state.nextAllowedAt = ceiling;
      }
    }
    if (!this.eligible(id, current, reason)) {
      const cached = this.results.get(id);
      return cached ? { entry: structuredClone(cached), joined: false, fetched: false } : null;
    }
    const state = this.schedule(id);
    state.lastAttemptAt = current;
    state.nextAllowedAt = current + (reason === "poll" ? effectiveMinimum : eventFloor);
    this.changed();
    const work = task().then((entry) => {
      if (this.inFlight.get(id) === work) this.complete(id, entry, now(), effectiveMinimum);
      return entry;
    });
    this.inFlight.set(id, work);
    try {
      return { entry: await work, joined: false, fetched: true };
    } finally {
      if (this.inFlight.get(id) === work) this.inFlight.delete(id);
    }
  }

  isInFlight(id: string): boolean {
    return this.inFlight.has(id);
  }

  reset(id?: string): void {
    if (id) {
      this.schedules.delete(id);
      this.results.delete(id);
      this.inFlight.delete(id);
      return;
    }
    this.schedules.clear();
    this.results.clear();
    this.inFlight.clear();
  }
}
