import { describe, expect, test } from "bun:test";
import type { ProviderSnapshot, Snapshot } from "../../src/core/types.ts";
import { DEFAULT_SELECTION } from "../../src/core/types.ts";
import { buildStatusSummary, STATUS_SUMMARY_MAX } from "../../src/section/summary.ts";
import { bridgeUnavailableMessage } from "../../src/core/snapshot-merge.ts";
import { NOW, RESET } from "../fixtures/provider.ts";

const provider = (overrides: Partial<ProviderSnapshot> = {}): ProviderSnapshot => ({
  connectionId: "bridge-openrouter",
  kind: "openrouter",
  label: "OpenRouter",
  state: "ok",
  fetchedAt: new Date(NOW).toISOString(),
  refreshing: false,
  windows: [
    { id: "daily", label: "Daily", remainingPercent: 25, resetAt: RESET, durationSeconds: 86_400 },
  ],
  caps: [],
  balances: [],
  ...overrides,
});

const snapshot = (...providers: ProviderSnapshot[]): Snapshot => ({
  version: 1,
  generatedAt: new Date(NOW).toISOString(),
  providers,
});

describe("status summary", () => {
  test("shows the least remaining visible window with its reset", () => {
    const result = buildStatusSummary(
      snapshot(
        provider({ connectionId: "bridge-codex", kind: "codex", label: "OpenAI", windows: [
          { id: "primary", label: "5h", remainingPercent: 60, resetAt: RESET, durationSeconds: 18_000 },
        ] }),
        provider({ windows: [
          { id: "daily", label: "Daily", remainingPercent: 20, resetAt: RESET, durationSeconds: 86_400 },
        ] }),
      ),
      DEFAULT_SELECTION,
      NOW,
    );
    expect(result).toBe("OpenRouter 20% left · resets 12h");
  });

  test("used mode shows the used share", () => {
    const result = buildStatusSummary(
      snapshot(provider({ windows: [
        { id: "daily", label: "Daily", remainingPercent: 25, resetAt: RESET, durationSeconds: 86_400 },
      ] })),
      { ...DEFAULT_SELECTION, quotaDisplay: "used" },
      NOW,
    );
    expect(result).toBe("OpenRouter 75% used · resets 12h");
  });

  test("honours provider and window visibility", () => {
    const hidden = provider({
      connectionId: "bridge-codex",
      kind: "codex",
      label: "OpenAI",
      windows: [{ id: "primary", label: "5h", remainingPercent: 1, resetAt: RESET, durationSeconds: 18_000 }],
    });
    const shown = provider({
      windows: [
        { id: "hidden-window", label: "Hidden", remainingPercent: 2, resetAt: RESET, durationSeconds: 86_400 },
        { id: "daily", label: "Daily", remainingPercent: 40, resetAt: RESET, durationSeconds: 86_400 },
      ],
    });
    const selection = {
      ...DEFAULT_SELECTION,
      saved: true,
      providers: ["bridge-openrouter"],
      windows: { "bridge-openrouter": ["daily"] },
    };
    expect(buildStatusSummary(snapshot(hidden, shown), selection, NOW)).toBe("OpenRouter 40% left · resets 12h");
  });

  test("ignores stale, expired, errored, reset-less and balance-only entries", () => {
    const stale = provider({
      connectionId: "bridge-codex",
      kind: "codex",
      label: "OpenAI",
      windows: [{ id: "primary", label: "5h", remainingPercent: 1, resetAt: RESET, durationSeconds: 18_000 }],
      error: { code: "provider_error", message: bridgeUnavailableMessage },
    });
    const messy = provider({
      windows: [
        { id: "expired", label: "Expired", remainingPercent: 1, resetAt: new Date(NOW - 60_000).toISOString(), durationSeconds: 86_400 },
        { id: "errored", label: "Errored", remainingPercent: 2, resetAt: RESET, error: { code: "bad_response", message: "Usage unavailable." } },
        { id: "no-reset", label: "No reset", remainingPercent: 3, durationSeconds: 86_400 },
        { id: "good", label: "Good", remainingPercent: 45, resetAt: RESET, durationSeconds: 86_400 },
      ],
    });
    const balanceOnly = provider({
      connectionId: "bridge-exa",
      kind: "exa",
      label: "Exa",
      windows: [],
      balances: [{ id: "credits", label: "Credits", value: 10, unit: "USD" }],
    });
    expect(buildStatusSummary(snapshot(stale, messy, balanceOnly), DEFAULT_SELECTION, NOW)).toBe(
      "OpenRouter 45% left · resets 12h",
    );
  });

  test("includes spend caps without a reset suffix", () => {
    const result = buildStatusSummary(
      snapshot(provider({
        windows: [{ id: "daily", label: "Daily", remainingPercent: 60, resetAt: RESET, durationSeconds: 86_400 }],
        caps: [{ id: "monthly", label: "Monthly spend", used: 90, limit: 100, unit: "USD" }],
      })),
      DEFAULT_SELECTION,
      NOW,
    );
    expect(result).toBe("OpenRouter 10% left");
  });

  test("drops the reset before shortening the provider label and stays within 60 characters", () => {
    const resetDropped = buildStatusSummary(
      snapshot(provider({
        label: "OpenRouter Enterprise Workspace Quota Plan",
        windows: [{ id: "daily", label: "Daily", remainingPercent: 50, resetAt: RESET, durationSeconds: 86_400 }],
      })),
      DEFAULT_SELECTION,
      NOW,
    );
    expect(resetDropped).toBe("OpenRouter Enterprise Workspace Quota Plan 50% left");
    expect(resetDropped!.length).toBeLessThanOrEqual(STATUS_SUMMARY_MAX);

    const truncated = buildStatusSummary(
      snapshot(provider({
        label: "A very long provider label that would never fit inside the header summary limit",
        windows: [{ id: "daily", label: "Daily", remainingPercent: 50, resetAt: RESET, durationSeconds: 86_400 }],
      })),
      DEFAULT_SELECTION,
      NOW,
    );
    expect(truncated!.length).toBe(STATUS_SUMMARY_MAX);
    expect(truncated!.endsWith("… 50% left")).toBe(true);
  });

  test("returns nothing without a fresh visible reading or when approval is required", () => {
    const stale = provider({
      error: { code: "provider_error", message: bridgeUnavailableMessage },
    });
    expect(buildStatusSummary(null, DEFAULT_SELECTION, NOW)).toBeNull();
    expect(buildStatusSummary(snapshot(provider()), DEFAULT_SELECTION, NOW, true)).toBeNull();
    expect(buildStatusSummary(snapshot(stale), DEFAULT_SELECTION, NOW)).toBeNull();
    expect(buildStatusSummary(snapshot(provider({
      state: "error",
      error: { code: "auth", message: "Rejected." },
      windows: [],
    })), DEFAULT_SELECTION, NOW)).toBeNull();
  });
});
