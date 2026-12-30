import type { Balance, Cap, DisplaySelection, ProviderSnapshot, QuotaWindow } from "../../core/types.ts";
import { AZURE_OBSERVATION } from "../../core/bridge.ts";
import {
  benchmarkPercent,
  capRemaining,
  capRemainingPercent,
  effectiveResetAt,
  formatAge,
  formatAmount,
  formatRelativeShort,
  formatReset,
  formatResetShort,
  isWindowExpired,
  visibleBalances,
} from "../../core/normalize.ts";
import { barState, stateClass } from "./status.ts";
import { providerIcon } from "./icons.ts";
import { collapsedItemMode, isBalanceVisible, isBridgeWaitingPlaceholder, normalizeCollapsedMode } from "../preferences.ts";
import { hasStaleNotice, bridgeWaitingMessage } from "../../core/snapshot-merge.ts";
import { escapeAttr, escapeHtml } from "./html.ts";
import { renderWarning } from "./warning.ts";

const label = (value: string): string => escapeHtml(value);

const providerTitle = (
  provider: ProviderSnapshot,
  collapsed: boolean,
  summary = "",
): string => {
  const bodyId = `quota-provider-${provider.connectionId}`;
  return `<h3><button type="button" class="quota-provider-toggle" data-action="toggle-provider" data-provider="${escapeAttr(provider.connectionId)}" aria-expanded="${!collapsed}" aria-controls="${escapeAttr(bodyId)}" title="${collapsed ? "Expand" : "Collapse"} ${escapeAttr(provider.label)}">
    <span class="quota-provider-icon" aria-hidden="true"><span class="quota-provider-logo">${providerIcon(provider.kind)}</span><span class="quota-provider-chevron"><svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></span></span><span class="quota-provider-name">${label(provider.label)}</span>${summary}${
      provider.refreshing
        ? `<span class="quota-provider-refresh" role="status" aria-label="Refreshing quota"><span class="quota-spinner" aria-hidden="true"></span></span>`
        : ""
    }
  </button></h3>`;
};

const windowIssue = (window: QuotaWindow, historical: boolean): string | undefined => {
  if (window.error) return window.error.message || "Quota unavailable.";
  if (typeof window.remainingPercent !== "number" || !Number.isFinite(window.remainingPercent)) {
    return "Quota unavailable.";
  }
  if (!historical && !Number.isFinite(Date.parse(window.resetAt ?? ""))) {
    return "Reset time unavailable.";
  }
};

const unknownAzureReset = (providerId: string, window: QuotaWindow): boolean =>
  providerId === AZURE_OBSERVATION.connectionId && !Number.isFinite(Date.parse(window.resetAt ?? ""));

export const renderWindow = (
  window: QuotaWindow,
  selection: DisplaySelection,
  now: number,
  historical = false,
  providerId = "",
  providerWindows: readonly QuotaWindow[] = [],
): string => {
  const unknownReset = unknownAzureReset(providerId, window);
  const issue = windowIssue(window, historical || unknownReset);
  if (issue) {
    return `<div class="quota-row quota-row-window quota-window-error" data-window="${escapeAttr(window.id)}">
      <span class="quota-label">${label(window.label)}</span>
      ${renderWarning(`window-${providerId}:${window.id}`, `${window.label} quota warning`, issue)}
    </div>`;
  }
  const resetAt = effectiveResetAt(window, providerWindows) ?? window.resetAt;
  const expired = isWindowExpired({ resetAt }, now);
  const remaining = window.remainingPercent!;
  const mode = selection.quotaDisplay;
  const showUsed = mode === "used";
  const percent = showUsed ? 100 - remaining : remaining;
  const rawLimit = window.limit;
  const rawUsed = window.used;
  const rawValue =
    rawLimit && rawUsed
      ? `${showUsed ? rawUsed.value : Math.max(0, rawLimit.value - rawUsed.value)} / ${rawLimit.value}${
          window.label.toLowerCase().includes(rawLimit.unit.toLowerCase())
            ? ""
            : ` ${rawLimit.unit}`
        }`
      : `${percent.toFixed(0)}%`;

  if (expired || historical || unknownReset) {
    const resetNote = expired ? "The reset time has passed." : "";
    return `
    <div class="quota-row quota-row-line quota-row-window quota-historical" data-window="${escapeAttr(window.id)}" data-historical="true">
      <span class="quota-label">${label(window.label)}</span>
      <div class="quota-bar" role="img" aria-label="${escapeAttr(window.label)} last sampled ${escapeAttr(percent.toFixed(0))}% ${mode}${expired ? `. ${resetNote}` : ""}">
        <span class="quota-fill" style="width:${percent.toFixed(2)}%"></span>
      </div>
      <span class="quota-value">${escapeHtml(rawValue)}</span>
      <span class="quota-reset"${expired ? ` title="${resetNote}"` : ""}>${unknownReset
        ? renderWarning(`window-${providerId}:${window.id}`, `${window.label} quota warning`, "Reset time unavailable.")
        : expired ? "past" : ""}</span>
    </div>`;
  }

  const benchmark = benchmarkPercent(window, now);
  const state = barState(remaining, benchmark, selection.cutoffPercent);
  const displayBenchmark = showUsed && benchmark !== null ? 100 - benchmark : benchmark;
  const shortReset = formatResetShort(resetAt!, selection.resetTime, now);
  const fullReset = formatReset(resetAt!, selection.resetTime, now);
  const benchmarkMark =
    displayBenchmark === null
      ? ""
      : `<span class="quota-benchmark" style="left:${displayBenchmark.toFixed(2)}%" title="Even-use benchmark ${displayBenchmark.toFixed(0)}% ${mode}"></span>`;
  return `
    <div class="quota-row quota-row-line quota-row-window" data-window="${escapeAttr(window.id)}">
      <span class="quota-label">${label(window.label)}</span>
      <div class="quota-bar ${stateClass(state)}" role="img" aria-label="${escapeAttr(window.label)} ${percent.toFixed(0)}% ${mode}, resets ${escapeAttr(fullReset)}">
        <span class="quota-fill" style="width:${percent.toFixed(2)}%"></span>
        ${benchmarkMark}
      </div>
      <span class="quota-value">${escapeHtml(rawValue)}</span>
      <span class="quota-reset" title="resets ${escapeAttr(fullReset)}">${escapeHtml(shortReset)}</span>
    </div>`;
};

export const renderCap = (cap: Cap, mode: DisplaySelection["quotaDisplay"] = "remaining"): string => {
  const amount = mode === "used" ? cap.used : capRemaining(cap);
  const remainingPercent = capRemainingPercent(cap);
  const percent = mode === "used" && cap.limit > 0 ? 100 - remainingPercent : remainingPercent;
  const value =
    cap.unit === "USD"
      ? `${formatAmount(amount, cap.unit)} / ${formatAmount(cap.limit, cap.unit)}`
      : cap.label.toLowerCase().includes(cap.unit.toLowerCase())
        ? `${amount} / ${cap.limit}`
        : `${amount} / ${cap.limit} ${cap.unit}`;
  return `
    <div class="quota-row quota-row-line quota-row-cap" data-cap="${escapeAttr(cap.id)}" title="no reset">
      <span class="quota-label">${label(cap.label)}</span>
      <div class="quota-bar" role="img" aria-label="${escapeAttr(cap.label)} ${percent.toFixed(0)}% ${mode}">
        <span class="quota-fill" style="width:${percent.toFixed(2)}%"></span>
      </div>
      <span class="quota-value">${escapeHtml(value)}</span>
    </div>`;
};

export const renderBalance = (balance: Balance): string => `
  <div class="quota-row quota-row-line quota-row-balance" data-balance="${escapeAttr(balance.id)}">
    <span class="quota-label">${label(balance.label)}</span>
    <span class="quota-value">${escapeHtml(formatAmount(balance.value, balance.unit))}</span>
  </div>`;

const collapsedWindowRow = (
  window: QuotaWindow,
  selection: DisplaySelection,
  now: number,
  historical: boolean,
  providerWindows: readonly QuotaWindow[] = [],
  sampleAge = "",
): string => {
  const resetAt = effectiveResetAt(window, providerWindows) ?? window.resetAt;
  const expired = isWindowExpired({ resetAt }, now);
  const percent = selection.quotaDisplay === "used"
    ? 100 - window.remainingPercent!
    : window.remainingPercent!;
  const reset = expired ? "past" : historical ? "" : !resetAt
    ? "no reset"
    : formatResetShort(resetAt, selection.resetTime, now);
  const summary = expired || historical
    ? "last sampled"
    : resetAt ? `resets ${formatReset(resetAt, selection.resetTime, now)}` : "no reset";
  return `<span class="quota-provider-summary${expired || historical ? " quota-historical" : ""}" data-collapsed-window="${escapeAttr(window.id)}" title="${escapeAttr(window.label)} ${percent.toFixed(0)}% ${selection.quotaDisplay}, ${escapeAttr(summary)}${sampleAge ? `. ${escapeAttr(sampleAge)}` : ""}">
    <span class="quota-label">${label(window.label)}</span>
    <span class="quota-value">${percent.toFixed(0)}%</span>
    <span class="quota-reset">${escapeHtml(reset)}</span>
  </span>`;
};

export const collapsedSummary = (
  provider: ProviderSnapshot,
  selection: DisplaySelection,
  now: number,
  mode: string,
): string => {
  if (provider.state !== "ok") return "";

  const balances = isBalanceVisible(selection, provider.connectionId)
    ? visibleBalances(provider.balances)
    : [];
  const selectedBalance = balances.find((balance) => collapsedItemMode("balance", balance.id) === mode);
  const selectedCap = provider.caps.find((cap) => collapsedItemMode("cap", cap.id) === mode);

  if (!selectedBalance && !selectedCap) {
    const historical = hasStaleNotice(provider);
    const usable = provider.windows.filter((window) =>
      !windowIssue(window, historical || unknownAzureReset(provider.connectionId, window)));
    mode = normalizeCollapsedMode(mode, usable);
    let chosen: QuotaWindow | undefined;
    if (mode === "earliest-reset") {
      const resetTime = (window: QuotaWindow): number => {
        const resetAt = effectiveResetAt(window, provider.windows);
        return resetAt ? Date.parse(resetAt) : Number.NaN;
      };
      chosen = usable
        .filter((window) => Number.isFinite(resetTime(window)))
        .sort((left, right) => resetTime(left) - resetTime(right))[0];
    } else if (mode === "least-remaining") {
      chosen = usable.sort(
        (left, right) => (left.remainingPercent ?? 100) - (right.remainingPercent ?? 100),
      )[0];
    } else {
      chosen = usable.find((window) => collapsedItemMode("window", window.id) === mode);
    }
    chosen ??= usable[0];
    if (chosen) {
      const sampleAge = provider.kind === "azure-foundry" && provider.fetchedAt
        ? `Last sampled ${formatAge(provider.fetchedAt, now)}.`
        : "";
      return collapsedWindowRow(chosen, selection, now,
        historical || unknownAzureReset(provider.connectionId, chosen), provider.windows, sampleAge);
    }
  }

  const cap = selectedCap ?? (selectedBalance ? undefined : provider.caps[0]);
  if (cap) {
    const value = selection.quotaDisplay === "used" ? cap.used : capRemaining(cap);
    const amount =
      cap.unit === "USD"
        ? `${formatAmount(value, cap.unit)} / ${formatAmount(cap.limit, cap.unit)}`
        : `${value} / ${cap.limit} ${cap.unit}`;
    return `<span class="quota-provider-summary" data-collapsed-cap="${escapeAttr(cap.id)}">
      <span class="quota-label">${label(cap.label)}</span>
      <span class="quota-value">${escapeHtml(amount)}</span>
    </span>`;
  }
  const balance = selectedBalance ?? balances[0];
  if (balance) {
    const value = formatAmount(balance.value, balance.unit);
    return `<span class="quota-provider-summary" data-collapsed-balance="${escapeAttr(balance.id)}">
      <span class="quota-label" title="${escapeAttr(balance.label)}">${label(balance.label)}</span>
      <span class="quota-value">${escapeHtml(value)}</span>
    </span>`;
  }
  if (provider.windows.length) return "";
  return `<span class="quota-provider-summary quota-provider-empty"><span class="quota-status-text">No quota windows reported.</span></span>`;
};

export const renderProvider = (
  provider: ProviderSnapshot,
  selection: DisplaySelection,
  now: number,
  collapsed = false,
  collapsedMode = "least-remaining",
): string => {
  const historical = hasStaleNotice(provider);
  const waiting = isBridgeWaitingPlaceholder(provider);
  const sampleAge = provider.fetchedAt ? `Last sampled ${formatAge(provider.fetchedAt, now)}.` : "";
  const details: string[] = [];
  if (provider.state === "error" && !waiting) {
    const retryAt = provider.error?.retryAt;
    const retry = retryAt && Date.parse(retryAt) > now
      ? ` Retry in ${formatRelativeShort(retryAt, now)}.`
      : "";
    details.push(`${provider.error?.message ?? "Could not load quota."}${retry}`);
  } else if (historical && provider.error) {
    details.push([provider.error.message, sampleAge].filter(Boolean).join(" "));
  }
  if (collapsed && provider.state === "ok") {
    for (const window of provider.windows) {
      const unknownReset = unknownAzureReset(provider.connectionId, window);
      const issue = windowIssue(window, historical || unknownReset) ??
        (unknownReset ? "Reset time unavailable." : undefined);
      if (issue) details.push(`${window.label}: ${issue}`);
    }
    if (details.length && provider.kind === "azure-foundry" && sampleAge && !historical) details.push(sampleAge);
  }
  const warning = details.length
    ? renderWarning(`provider-${provider.connectionId}`, `${provider.label} quota warning`, details.join("\n"))
    : "";
  const sectionId = `quota-provider-${provider.connectionId}`;
  const open = (content: string, summary = ""): string => `<section class="quota-provider" id="${escapeAttr(sectionId)}" data-provider="${escapeAttr(provider.connectionId)}">
    <div class="quota-provider-heading">${providerTitle(provider, collapsed, summary)}${warning}</div>
    ${content}
  </section>`;

  if (provider.state === "unconfigured") {
    return open(`<div class="quota-row quota-row-line quota-window-status" role="status">
      <span class="quota-status-text">${label(provider.error?.message ?? "Sign in through OpenCode, then refresh.")}</span>
    </div>`);
  }
  if (waiting) {
    return open(`<div class="quota-row quota-row-line quota-window-status" role="status">
      <span class="quota-status-text">${label(bridgeWaitingMessage)}</span>
    </div>`);
  }
  if (provider.state === "error") return open("");
  if (provider.state === "loading") {
    return open(`<div class="quota-row quota-row-loading" role="status">Loading quota…</div>`);
  }
  if (collapsed) return open("", collapsedSummary(provider, selection, now, collapsedMode));

  const windows = provider.windows.length
    ? `<div class="quota-window-rows">${provider.windows
        .map((window) => renderWindow(window, selection, now, historical, provider.connectionId, provider.windows))
        .join("")}</div>`
    : "";
  const ageNotice = !historical && sampleAge &&
    (provider.kind === "azure-foundry" ||
      provider.windows.some((window) => !windowIssue(window, false) && isWindowExpired(window, now)))
    ? `<div class="quota-row quota-row-line quota-window-status" role="status">
        <span class="quota-status-text">${label(sampleAge)}</span>
      </div>`
    : "";
  const caps = provider.caps.map((cap) => renderCap(cap, selection.quotaDisplay)).join("");
  const balances = visibleBalances(provider.balances).map(renderBalance).join("");
  const empty =
    !windows && !caps && !balances && !warning
      ? `<div class="quota-empty">No quota windows reported.</div>`
      : "";
  return open(`${windows}${caps}${balances}${ageNotice}${empty}`);
};
