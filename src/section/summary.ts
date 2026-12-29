import type { DisplaySelection, Snapshot } from "../core/types.ts";
import {
  capRemainingPercent,
  effectiveResetAt,
  formatResetShort,
  isWindowExpired,
} from "../core/normalize.ts";
import { isProviderVisible, isWindowVisible, orderedConnectionIds } from "../core/selection.ts";
import { hasStaleNotice } from "../core/snapshot-merge.ts";
import { isProviderDisplayable } from "./preferences.ts";

/** Host limit for the Work Status header summary (`GUEST_STATUS_SUMMARY_MAX`). */
export const STATUS_SUMMARY_MAX = 60;

const collapseWhitespace = (value: string): string => value.replace(/\s+/g, " ").trim();

const fitSummary = (label: string, suffix: string, resetSuffix: string): string => {
  const full = `${label}${suffix}${resetSuffix}`;
  if (full.length <= STATUS_SUMMARY_MAX) return full;
  const withoutReset = `${label}${suffix}`;
  if (withoutReset.length <= STATUS_SUMMARY_MAX) return withoutReset;
  const room = STATUS_SUMMARY_MAX - suffix.length;
  if (room <= 0) return `${label.slice(0, STATUS_SUMMARY_MAX)}`.trim();
  const shortened = label.length > room
    ? `${label.slice(0, Math.max(1, room - 1)).trimEnd()}…`
    : label;
  return `${shortened}${suffix}`.slice(0, STATUS_SUMMARY_MAX);
};

/**
 * The host shows this beside the Quotas header while the section is folded.
 * Report the most constrained visible fresh bar (resetting window or cap),
 * following the same visibility and remaining/used choice as the panel.
 * Stale readings, expired windows, errors and balances are not summarized.
 */
export const buildStatusSummary = (
  snapshot: Snapshot | null,
  selection: DisplaySelection,
  now: number,
  approvalRequired = false,
): string | null => {
  if (!snapshot || approvalRequired) return null;
  const ordered = orderedConnectionIds(
    snapshot.providers.map((provider) => provider.connectionId),
    selection.providerOrder,
  );
  let best: { label: string; remainingPercent: number; resetAt?: string } | null = null;
  const consider = (label: string, remainingPercent: number, resetAt?: string): void => {
    const normalized = Math.min(100, Math.max(0, remainingPercent));
    if (best && normalized >= best.remainingPercent) return;
    best = { label: collapseWhitespace(label), remainingPercent: normalized, resetAt };
  };
  for (const id of ordered) {
    const provider = snapshot.providers.find((entry) => entry.connectionId === id);
    if (
      !provider ||
      provider.state !== "ok" ||
      !isProviderDisplayable(provider) ||
      !isProviderVisible(selection, id) ||
      hasStaleNotice(provider)
    ) continue;
    for (const window of provider.windows) {
      if (!isWindowVisible(selection, id, window.id) || window.error) continue;
      const remaining = window.remainingPercent;
      if (typeof remaining !== "number" || !Number.isFinite(remaining)) continue;
      const resetAt = effectiveResetAt(window, provider.windows) ?? window.resetAt;
      if (!resetAt || !Number.isFinite(Date.parse(resetAt)) || isWindowExpired({ resetAt }, now)) continue;
      consider(provider.label, remaining, resetAt);
    }
    for (const cap of provider.caps) {
      if (!(cap.limit > 0)) continue;
      consider(provider.label, capRemainingPercent(cap));
    }
  }
  if (!best) return null;
  const chosen: { label: string; remainingPercent: number; resetAt?: string } = best;
  const showUsed = selection.quotaDisplay === "used";
  const percent = Math.round(showUsed ? 100 - chosen.remainingPercent : chosen.remainingPercent);
  const suffix = ` ${percent}% ${showUsed ? "used" : "left"}`;
  let resetSuffix = "";
  if (chosen.resetAt) {
    const reset = formatResetShort(chosen.resetAt, selection.resetTime, now);
    if (reset && reset !== "unknown" && reset !== "now") resetSuffix = ` · resets ${reset}`;
  }
  return fitSummary(chosen.label, suffix, resetSuffix);
};
