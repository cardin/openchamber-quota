import { connectHost } from "@openchamber/sdk";
import { applyHostReady } from "@openchamber/sdk/ui";
import type { DisplaySelection, SettingsEnvelope, Snapshot } from "../core/types.ts";
import { visibleBalances } from "../core/normalize.ts";
import { DEFAULT_SELECTION } from "../core/types.ts";
import { isBridgeConnectionId } from "../core/bridge.ts";
import { isQuotaEventTopic, QUOTA_EVENTS } from "../core/events.ts";
import { bridgeNeverReadMessage } from "../core/snapshot-merge.ts";
import {
  hasAuthenticationAttempt,
  isBalanceVisible,
  isBridgeUnavailablePlaceholder,
  isProviderAuthError,
  isProviderDisplayable,
  isProviderVisible,
  isWindowVisible,
  orderedConnectionIds,
} from "./preferences.ts";
import { serviceCall } from "./host.ts";
import { SnapshotController } from "./refresh.ts";
import { buildStatusSummary } from "./summary.ts";
import { renderEmpty, renderPanelWarning } from "./view/empty.ts";
import { renderProvider } from "./view/window.ts";
import { bindProviderInfoDisclosures } from "./info-disclosure.ts";

const host = connectHost();
const call = serviceCall(host);
const root = document.querySelector<HTMLElement>("#root");
if (!root) throw new Error("Missing #root");

let snapshot: Snapshot | null = null;
let selection: DisplaySelection = { ...DEFAULT_SELECTION };
let revision = 0;
let settingsReady = false;
let approvalRequired = false;
let started = false;
let disposed = false;
let error = "";
let controller: SnapshotController | null = null;
let resetTimer: ReturnType<typeof setTimeout> | null = null;
let headerControl = false;
let statusControlSupport = false;
let statusSummarySupport = false;
let statusScope: number | undefined;
let publishedSummary: { summary: string | null; scope: number } | null = null;
let statusDirectory: string | null = null;
let publishedControls: { key: string } | null = null;
let refreshRevealed = false;
let refreshAlwaysVisible = false;
let hideRefreshTimer: ReturnType<typeof setTimeout> | null = null;
let currentDetails: string[] = [];
let warningToast = "";
let lastHeight = 0;
const pendingCollapse = new Map<string, boolean>();
let savingCollapse = false;
let providerInfoDisclosures: ReturnType<typeof bindProviderInfoDisclosures> | null = null;

const isCollapsed = (id: string): boolean =>
  pendingCollapse.get(id) ?? selection.collapsedProviders?.includes(id) ?? false;

const applySettings = (body: unknown): boolean => {
  const envelope = body as Partial<SettingsEnvelope> | null;
  if (envelope?.version !== 1 || !envelope.selection || typeof envelope.revision !== "number") {
    return false;
  }
  // A poll started before a save can finish after it.
  if (envelope.revision >= revision) {
    selection = envelope.selection;
    revision = envelope.revision;
  }
  return true;
};

const saveCollapse = async (): Promise<void> => {
  if (savingCollapse) return;
  savingCollapse = true;
  try {
    while (pendingCollapse.size > 0) {
      const changes = Object.fromEntries(pendingCollapse);
      let saved = false;
      try {
        for (let attempt = 0; attempt < 2; attempt++) {
          const response = await call({
            method: "PATCH",
            path: "/settings",
            body: { expectedRevision: revision, changes: { collapsedProviders: changes } },
          });
          if ((response.status !== 200 && response.status !== 409) || !applySettings(response.body)) break;
          if (response.status === 200) {
            saved = true;
            break;
          }
        }
      } catch {
        // Restore the last saved state below if the service cannot be reached.
      }
      for (const [id, value] of Object.entries(changes)) {
        // Leave a newer click queued if the user changed their mind during the write.
        if (pendingCollapse.get(id) === value) pendingCollapse.delete(id);
      }
      render();
      if (!saved && !disposed) {
        void host.toast({ kind: "error", message: "Could not save which providers are collapsed." }).catch(() => undefined);
      }
    }
  } finally {
    savingCollapse = false;
  }
};

const refreshIcon = `<svg class="lucide lucide-rotate-cw" viewBox="0 0 24 24" width="12" height="12" aria-hidden="true">
  <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M21 3v5h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

const scheduleReset = (next: Snapshot): void => {
  if (resetTimer) clearTimeout(resetTimer);
  resetTimer = null;
  const now = Date.now();
  const upcoming = next.providers
    .flatMap((provider) => provider.windows)
    .map((window) => (window.resetAt ? Date.parse(window.resetAt) : NaN))
    .filter((time) => Number.isFinite(time) && time > now)
    .sort((left, right) => left - right)[0];
  if (!upcoming) return;
  resetTimer = setTimeout(
    () => void controller?.refresh(),
    Math.min(upcoming - now + 1000, 24 * 60 * 60 * 1000),
  );
};

const reportHeight = (): void => {
  const body = document.body;
  if (!body) return;
  // Tooltips float above the rows. Include their extent in the iframe height
  // without inserting a row or moving the sampled bars.
  const bodyBox = body.getBoundingClientRect();
  const bottom = Math.max(bodyBox.bottom, ...Array.from(
    root.querySelectorAll<HTMLElement>(".quota-warning-tooltip, .quota-info-tooltip"),
    (tooltip) => tooltip.getBoundingClientRect().bottom,
  ));
  const height = Math.ceil(bottom - bodyBox.top);
  if (!Number.isFinite(height) || height < 1 || height === lastHeight) return;
  lastHeight = height;
  void host.setHeight(height).catch(() => {
    lastHeight = 0;
  });
};

const scheduleHeightReport = (): void => {
  if (typeof requestAnimationFrame === "function") requestAnimationFrame(reportHeight);
  else reportHeight();
};

const syncHeaderControls = async (details: string[]): Promise<void> => {
  if (!statusControlSupport) return;
  const controls = [
    ...(details.length
      ? [{ kind: "button" as const, id: "quota-error", label: "⚠" }]
      : []),
    ...(!approvalRequired && (refreshRevealed || refreshAlwaysVisible)
      ? [{ kind: "button" as const, id: "refresh", label: "↻" }]
      : []),
  ];
  const key = JSON.stringify(controls);
  if (key === publishedControls?.key) return;
  const publication = { key };
  publishedControls = publication;
  try {
    await host.setStatusControls(controls);
    if (disposed || publishedControls !== publication) return;
    if (!headerControl) {
      headerControl = true;
      render();
    }
  } catch {
    if (disposed || publishedControls !== publication) return;
    statusControlSupport = false;
    publishedControls = null;
    if (headerControl) {
      headerControl = false;
      render();
    }
  }
};

const revealRefresh = (): void => {
  if (disposed || approvalRequired) return;
  if (hideRefreshTimer !== null) clearTimeout(hideRefreshTimer);
  hideRefreshTimer = null;
  if (refreshRevealed) return;
  refreshRevealed = true;
  void syncHeaderControls(currentDetails);
};

const concealRefresh = (event: PointerEvent): void => {
  if (disposed || refreshAlwaysVisible || !refreshRevealed) return;
  if (hideRefreshTimer !== null) clearTimeout(hideRefreshTimer);
  // Leaving through the top means the pointer is heading for the header action.
  hideRefreshTimer = setTimeout(() => {
    hideRefreshTimer = null;
    if (disposed || !refreshRevealed || approvalRequired) return;
    refreshRevealed = false;
    void syncHeaderControls(currentDetails);
  }, event.clientY <= 2 ? 3000 : 400);
};

const syncStatusSummary = (summary: string | null): void => {
  if (!statusSummarySupport || statusScope === undefined) return;
  const scope = statusScope;
  if (publishedSummary?.summary === summary && publishedSummary.scope === scope) return;
  const publication = { summary, scope };
  publishedSummary = publication;
  void host.setStatusSummary(summary).catch(() => {
    if (disposed || publishedSummary !== publication) return;
    // A stale scope or transient refusal can retry on the next render.
    publishedSummary = null;
  });
};

const render = (): void => {
  if (disposed) return;
  const now = Date.now();
  const providers = snapshot?.providers ?? [];
  const hasConfigured = providers.some(isProviderDisplayable);
  const bridgeProviders = providers.filter((provider) => isBridgeConnectionId(provider.connectionId));
  const hasAuthError = providers.some(isProviderAuthError);
  const hasAttempt = bridgeProviders.some(hasAuthenticationAttempt);
  const bridgeProblem = bridgeProviders.find(isBridgeUnavailablePlaceholder);
  const panelDetails: string[] = [];
  if (approvalRequired) {
    panelDetails.push("Approval required. Approve Quota display in OpenChamber’s Extensions settings.");
  } else {
    if (error) panelDetails.push(error);
    if (hasAuthError) {
      panelDetails.push("A provider needs attention. Open Quota settings (sidebar → Pages) for details.");
    }
    if (bridgeProblem) {
      panelDetails.push(bridgeProblem.error?.message === bridgeNeverReadMessage
        ? bridgeNeverReadMessage
        : "The OpenCode plugin is unavailable. Check that OpenCode is running, then refresh.");
    }
  }
  const signInHint = !hasAuthError && !bridgeProblem && !hasAttempt && bridgeProviders.length > 0
    ? renderEmpty(true, false, false)
    : "";
  const ordered = orderedConnectionIds(
    (snapshot?.providers ?? []).map((provider) => provider.connectionId),
    selection.providerOrder,
  )
    .map((id) => snapshot?.providers.find((provider) => provider.connectionId === id))
    .filter((provider): provider is NonNullable<typeof provider> => provider !== undefined);
  const visible = ordered.flatMap((provider) => {
    if (!isProviderVisible(selection, provider.connectionId)) return [];
    if (!isProviderDisplayable(provider)) return [];
    const windows = provider.windows.filter((window) =>
      isWindowVisible(selection, provider.connectionId, window.id),
    );
    const balances = visibleBalances(provider.balances).filter(() =>
      isBalanceVisible(selection, provider.connectionId),
    );
    const hasReportedData =
      provider.windows.length > 0 ||
      provider.caps.length > 0 ||
      provider.balances.length > 0;
    if (hasReportedData && !windows.length && !provider.caps.length && !balances.length) {
      return [];
    }
    return [{ ...provider, windows, balances }];
  });

  let body = "";
  if (!approvalRequired) {
    if (!snapshot || !settingsReady) {
      if (!error) body = `<div class="quota-row quota-row-loading" role="status">Loading quota…</div>`;
    } else if (visible.length) {
      body = signInHint + visible.map((provider) =>
        renderProvider(
          provider,
          selection,
          now,
          isCollapsed(provider.connectionId),
          selection.collapsedQuota[provider.connectionId] ?? "least-remaining",
        ),
      ).join("");
    } else if (!panelDetails.length) {
      body = hasAttempt ? "" : signInHint || renderEmpty(providers.length > 0, false, hasConfigured);
    }
  }

  const showUsed = !approvalRequired && settingsReady && selection.quotaDisplay === "used" &&
    visible.some((provider) => provider.state === "ok" && (provider.windows.length > 0 || provider.caps.length > 0));
  warningToast = panelDetails.length
    ? `Quota error: ${panelDetails.join(" ")}`.slice(0, 480)
    : "";
  currentDetails = panelDetails;
  void syncHeaderControls(panelDetails);
  syncStatusSummary(buildStatusSummary(snapshot, selection, now, approvalRequired));
  const focused = document.activeElement;
  const focusedId = focused?.matches(".quota-warning-trigger, .quota-info-trigger") ? focused.id : "";
  root.innerHTML = `${approvalRequired ? "" : `<button type="button" class="quota-icon-button" data-action="refresh" aria-label="Refresh" title="Refresh">${refreshIcon}</button>`}
  ${headerControl ? "" : renderPanelWarning(panelDetails)}
  ${showUsed ? '<div class="quota-meta">Quota used</div>' : ""}
  ${body}`;
  root.classList.toggle("body-refresh", !headerControl && !approvalRequired);
  root.classList.toggle("header-refresh", headerControl);
  providerInfoDisclosures?.sync();
  if (focusedId) document.getElementById(focusedId)?.focus({ preventScroll: true });
  scheduleHeightReport();
};

if (typeof ResizeObserver === "function") {
  const observer = new ResizeObserver(scheduleHeightReport);
  observer.observe(root);
}

for (const event of ["pointerover", "pointerout", "focusin", "focusout"]) {
  root.addEventListener(event, scheduleHeightReport);
}

providerInfoDisclosures = bindProviderInfoDisclosures(root, scheduleHeightReport);

document.addEventListener("pointerover", revealRefresh, { passive: true });
document.documentElement.addEventListener("pointerleave", (event) => {
  if (event instanceof PointerEvent) concealRefresh(event);
}, { passive: true });

host.onStatusControl((event) => {
  if (event.id === "quota-error") {
    if (warningToast) void host.toast({ kind: "error", message: warningToast }).catch(() => undefined);
    return;
  }
  if (event.id === "refresh" && !approvalRequired) void controller?.refresh().then(render);
});

host.onServiceEvent((event) => {
  if (disposed || !started || !controller || !isQuotaEventTopic(event.topic)) return;
  if (event.topic === QUOTA_EVENTS.snapshot) void controller.load();
  else void controller.loadSettings();
});

root.addEventListener("click", (event) => {
  const target = (event.target as HTMLElement).closest<HTMLElement>("[data-action]");
  if (!target) return;
  if (target.dataset.action === "toggle-provider") {
    const providerId = target.dataset.provider;
    if (!providerId) return;
    pendingCollapse.set(providerId, !isCollapsed(providerId));
    render();
    void saveCollapse();
    return;
  }
  if (target.dataset.action !== "refresh") return;
  void (async () => {
    if (!controller) return;
    await controller.refresh();
    render();
  })();
});

window.addEventListener("pagehide", (event) => {
  if (event.persisted) return;
  disposed = true;
  providerInfoDisclosures?.destroy();
  providerInfoDisclosures = null;
  controller?.stop();
  if (resetTimer !== null) clearTimeout(resetTimer);
  resetTimer = null;
  if (hideRefreshTimer !== null) clearTimeout(hideRefreshTimer);
  hideRefreshTimer = null;
});

host.onReady((context) => {
  applyHostReady(context, document.documentElement);
  refreshAlwaysVisible = typeof window.matchMedia === "function" &&
    window.matchMedia("(hover: none)").matches;
  refreshRevealed = refreshAlwaysVisible || refreshRevealed;
  const scope = typeof context.statusScope === "number" ? context.statusScope : undefined;
  const scopeChanged = scope !== statusScope;
  if (scopeChanged) {
    statusScope = scope;
    // The host keys summaries by scope and clears them when the scope changes.
    publishedSummary = null;
  }
  const summarySupport = context.features?.statusSummary === true;
  const summarySupportChanged = summarySupport !== statusSummarySupport;
  statusSummarySupport = summarySupport;
  if (!started || context.directory !== statusDirectory) {
    // OpenChamber retires the header controls on a directory change, even
    // when it keeps this iframe mounted.
    statusDirectory = context.directory;
    statusControlSupport = context.features?.statusControls === true;
    publishedControls = null;
    headerControl = false;
    if (started) render();
  } else if (scopeChanged || summarySupportChanged) {
    render();
  }
  if (started) return;
  started = true;
  void (async () => {
    try {
      if (disposed) return;
      controller = new SnapshotController(
        call,
        (next) => {
          error = "";
          snapshot = next;
          scheduleReset(next);
          render();
        },
        (envelope: SettingsEnvelope) => {
          applySettings(envelope);
          render();
        },
        undefined,
        (required) => {
          if (required === approvalRequired) return;
          approvalRequired = required;
          if (required) render();
        },
        () => {
          error = "Could not load quota. Check that the quota service is running, then refresh.";
          render();
        },
      );
      await controller.start();
      settingsReady = true;
      render();
    } catch {
      error = "The quota service is unavailable.";
      render();
    }
  })();
});
