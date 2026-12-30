import type {
  Balance,
  Cap,
  DisplaySelection,
  ProviderKind,
  ProviderSnapshot,
  QuotaWindow,
} from "../../core/types.ts";
import {
  benchmarkPercent,
  capRemaining,
  capRemainingPercent,
  effectiveResetAt,
  formatAge,
  formatAmount,
  formatAmountCompact,
  formatAmountNumber,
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

const renderProviderInfo = (provider: ProviderSnapshot): string => {
  if (!provider.note) return "";
  const rawId = `quota-info-${provider.connectionId.replace(/[%\s]/g, encodeURIComponent)}`;
  const triggerId = escapeAttr(rawId);
  const tooltipId = escapeAttr(`${rawId}-details`);
  const accessibleName = provider.kind === "azure-cost"
    ? "About Azure cost data"
    : `About ${provider.label} data`;
  return `<button type="button" class="quota-info-trigger" id="${triggerId}" data-provider="${escapeAttr(provider.connectionId)}" aria-label="${escapeAttr(accessibleName)}" aria-describedby="${tooltipId}">
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 7h.01"/>
    </svg>
  </button><span class="quota-info-tooltip" id="${tooltipId}" role="tooltip">${label(provider.note)}</span>`;
};

const displayWindowLabel = (window: QuotaWindow, providerKind?: ProviderKind): string =>
  providerKind === "azure-cost" && window.id === "monthly-budget" ? "Monthly" : window.label;

const windowAmount = (
  window: QuotaWindow,
  showUsed: boolean,
): { plain: string; current: string; limit: string; description: string } | undefined => {
  const rawLimit = window.limit;
  const rawUsed = window.used;
  if (!rawLimit || !rawUsed) return undefined;
  const value = showUsed ? rawUsed.value : Math.max(0, rawLimit.value - rawUsed.value);
  const unit = rawLimit.unit;
  const currency = /^[A-Z]{3}$/.test(unit);
  let current: string;
  let limit: string;
  let currentFull: string;
  let limitFull: string;
  if (currency && unit === "USD") {
    current = formatAmountCompact(value, unit);
    limit = formatAmountCompact(rawLimit.value, unit);
    currentFull = current;
    limitFull = limit;
  } else if (currency) {
    current = formatAmountNumber(value);
    limit = `${formatAmountNumber(rawLimit.value)} ${unit}`;
    currentFull = `${current} ${unit}`;
    limitFull = limit;
  } else {
    const suffix = window.label.toLowerCase().includes(unit.toLowerCase()) ? "" : ` ${unit}`;
    current = String(value);
    limit = `${String(rawLimit.value)}${suffix}`;
    currentFull = current;
    limitFull = limit;
  }
  const action = showUsed ? (currency ? "spent" : "used") : "remaining";
  const description = window.id === "monthly-budget"
    ? `${currentFull} ${showUsed ? "spent" : "remaining"} of ${limitFull} monthly budget`
    : `${currentFull} ${action} of ${limitFull}`;
  return { plain: `${current} / ${limit}`, current, limit, description };
};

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

const resetText = (
  window: QuotaWindow,
  resetAt: string | undefined,
  selection: DisplaySelection,
  now: number,
  historical: boolean,
): { short: string; full: string; description: string } | undefined => {
  if (!resetAt || !Number.isFinite(Date.parse(resetAt))) return undefined;
  const short = formatResetShort(resetAt, selection.resetTime, now);
  const full = formatReset(resetAt, selection.resetTime, now);
  const description = historical
    ? selection.resetTime === "absolute"
      ? `Last known reset on ${full}`
      : `Last known reset ${full}`
    : window.id === "monthly-budget"
      ? selection.resetTime === "absolute"
        ? `Budget resets on ${full}`
        : `Budget resets ${full}`
      : `resets ${full}`;
  return { short, full, description };
};

export const renderWindow = (
  window: QuotaWindow,
  selection: DisplaySelection,
  now: number,
  historical = false,
  providerId = "",
  providerWindows: readonly QuotaWindow[] = [],
  providerKind?: ProviderKind,
): string => {
  const windowLabel = displayWindowLabel(window, providerKind);
  const issue = windowIssue(window, historical);
  if (issue) {
    return `<div class="quota-row quota-row-window quota-window-error" data-window="${escapeAttr(window.id)}">
      <span class="quota-label">${label(windowLabel)}</span>
      ${renderWarning(`window-${providerId}:${window.id}`, `${windowLabel} quota warning`, issue)}
    </div>`;
  }
  const resetAt = effectiveResetAt(window, providerWindows) ?? window.resetAt;
  const expired = isWindowExpired({ resetAt }, now);
  const remaining = window.remainingPercent!;
  const mode = selection.quotaDisplay;
  const showUsed = mode === "used";
  const percent = showUsed ? 100 - remaining : remaining;
  const amount = windowAmount(window, showUsed);
  const rawValue = amount?.plain ?? `${percent.toFixed(0)}%`;
  const valueMarkup = amount
    ? `<span class="quota-value" title="${escapeAttr(amount.description)}"><span class="quota-value-current">${escapeHtml(amount.current)}</span><span class="quota-value-separator"> / </span><span class="quota-value-limit">${escapeHtml(amount.limit)}</span></span>`
    : `<span class="quota-value">${escapeHtml(`${percent.toFixed(0)}%`)}</span>`;

  if (expired || historical) {
    const resetNote = expired ? "The reset time has passed." : "";
    const historicalReset = expired ? undefined : resetText(window, resetAt, selection, now, true);
    const resetDescription = expired
      ? resetNote
      : historicalReset?.description ?? "";
    const visibleReset = expired ? "past" : historicalReset?.short ?? "";
    const barLabel = `${windowLabel} last sampled ${percent.toFixed(0)}% ${mode}${
      resetDescription ? `. ${resetDescription}` : ""
    }`;
    return `
    <div class="quota-row quota-row-line quota-row-window quota-historical" data-window="${escapeAttr(window.id)}" data-historical="true">
      <span class="quota-label">${label(windowLabel)}</span>
      <div class="quota-bar" role="img" aria-label="${escapeAttr(barLabel)}">
        <span class="quota-fill" style="width:${percent.toFixed(2)}%"></span>
      </div>
      ${valueMarkup}
      <span class="quota-reset"${resetDescription ? ` title="${escapeAttr(resetDescription)}"` : ""}>${escapeHtml(visibleReset)}</span>
    </div>`;
  }

  const benchmark = benchmarkPercent(window, now);
  const state = barState(remaining, benchmark, selection.cutoffPercent);
  const displayBenchmark = showUsed && benchmark !== null ? 100 - benchmark : benchmark;
  const liveReset = resetText(window, resetAt, selection, now, false)!;
  const resetDescription = liveReset.description;
  const barLabel = `${windowLabel} ${percent.toFixed(0)}% ${mode}${
    amount ? `, ${amount.description}` : ""
  }, ${resetDescription}`;
  const benchmarkMark =
    displayBenchmark === null
      ? ""
      : `<span class="quota-benchmark" style="left:${displayBenchmark.toFixed(2)}%" title="Even-use benchmark ${displayBenchmark.toFixed(0)}% ${mode}"></span>`;
  return `
    <div class="quota-row quota-row-line quota-row-window" data-window="${escapeAttr(window.id)}">
      <span class="quota-label">${label(windowLabel)}</span>
      <div class="quota-bar ${stateClass(state)}" role="img" aria-label="${escapeAttr(barLabel)}">
        <span class="quota-fill" style="width:${percent.toFixed(2)}%"></span>
        ${benchmarkMark}
      </div>
      ${valueMarkup}
      <span class="quota-reset" title="${escapeAttr(resetDescription)}">${escapeHtml(liveReset.short)}</span>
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
  providerKind?: ProviderKind,
  sampleAge = "",
): string => {
  const windowLabel = displayWindowLabel(window, providerKind);
  const resetAt = effectiveResetAt(window, providerWindows) ?? window.resetAt;
  const expired = isWindowExpired({ resetAt }, now);
  const percent = selection.quotaDisplay === "used"
    ? 100 - window.remainingPercent!
    : window.remainingPercent!;
  const reset = expired ? undefined : resetText(window, resetAt, selection, now, historical);
  const visibleReset = expired ? "past" : reset ? reset.short : historical ? "" : "no reset";
  const summary = expired
    ? "last sampled"
    : historical
      ? reset ? `last sampled, ${reset.description}` : "last sampled"
      : reset ? `resets ${reset.full}` : "no reset";
  return `<span class="quota-provider-summary${expired || historical ? " quota-historical" : ""}" data-collapsed-window="${escapeAttr(window.id)}" title="${escapeAttr(windowLabel)} ${percent.toFixed(0)}% ${selection.quotaDisplay}, ${escapeAttr(summary)}${sampleAge ? `. ${escapeAttr(sampleAge)}` : ""}">
    <span class="quota-label">${label(windowLabel)}</span>
    <span class="quota-value">${percent.toFixed(0)}%</span>
    <span class="quota-reset">${escapeHtml(visibleReset)}</span>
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
    const usable = provider.windows.filter((window) => !windowIssue(window, historical));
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
    if (chosen) return collapsedWindowRow(chosen, selection, now, historical, provider.windows, provider.kind);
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
      const issue = windowIssue(window, historical);
      if (issue) details.push(`${window.label}: ${issue}`);
    }
  }
  const warning = details.length
    ? renderWarning(`provider-${provider.connectionId}`, `${provider.label} quota warning`, details.join("\n"))
    : "";
  const info = renderProviderInfo(provider);
  const sectionId = `quota-provider-${provider.connectionId}`;
  const open = (content: string, summary = ""): string => `<section class="quota-provider" id="${escapeAttr(sectionId)}" data-provider="${escapeAttr(provider.connectionId)}">
    <div class="quota-provider-heading">${providerTitle(provider, collapsed, summary)}${info}${warning}</div>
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
        .map((window) => renderWindow(window, selection, now, historical, provider.connectionId, provider.windows, provider.kind))
        .join("")}</div>`
    : "";
  const ageNotice = !historical && sampleAge &&
    provider.windows.some((window) => !windowIssue(window, false) && isWindowExpired(window, now))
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
