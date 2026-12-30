import { describe, expect, test } from "bun:test";
import { AZURE_COST_STALE_AFTER_MS } from "../../src/core/bridge.ts";
import { formatReset, formatResetShort } from "../../src/core/normalize.ts";
import { isStaleSample, staleMessageFor } from "../../src/core/snapshot-merge.ts";
import { DEFAULT_SELECTION } from "../../src/core/types.ts";
import { barState } from "../../src/section/view/status.ts";
import { renderBalance, renderCap, renderProvider, renderWindow } from "../../src/section/view/window.ts";
import { fixtureSnapshot, NOW, RESET } from "../fixtures/provider.ts";
import { bridgeProviderFixture } from "../fixtures/bridge.ts";

const usedSelection = { ...DEFAULT_SELECTION, quotaDisplay: "used" as const };

describe("display", () => {
  test("25% halfway shows a warning bar and a 50% benchmark", () => {
    const html = renderWindow(
      { id: "daily", label: "Daily", remainingPercent: 25, resetAt: "2026-11-24T00:00:00Z", durationSeconds: 86_400 },
      DEFAULT_SELECTION,
      NOW,
    );
    expect(html).toContain("width:25.00%");
    expect(html).toContain("left:50.00%");
    expect(html).toContain("state-warning");
    expect(html).toContain(">12h<");
  });

  test("danger below the cutoff and at zero", () => {
    expect(barState(9, 50, 10)).toBe("danger");
    const html = renderWindow(
      { id: "x", label: "X", remainingPercent: 0, resetAt: "2026-11-24T00:00:00Z", durationSeconds: 86_400 },
      DEFAULT_SELECTION,
      NOW,
    );
    expect(html).toContain("state-danger");
    expect(html).toContain("width:0.00%");
    expect(html).toContain("left:50.00%");
  });

  test("used mode mirrors the fill and benchmark but keeps the warning and reset", () => {
    const window = {
      id: "daily", label: "Daily", remainingPercent: 25, resetAt: "2026-11-24T06:00:00Z", durationSeconds: 86_400,
    };
    const html = renderWindow(window, usedSelection, NOW);
    expect(html).toContain("width:75.00%");
    expect(html).toContain("left:25.00%");
    expect(html).toContain(">75%<");
    expect(html).toContain("Daily 75% used, resets");
    expect(html).toContain("Even-use benchmark 25% used");
    expect(html).toContain("state-warning");
    expect(html).toContain(">18h<");
  });

  test("used mode shows actual credits and caps, but leaves balances unchanged", () => {
    const provider = {
      ...fixtureSnapshot().providers[0],
      windows: [{
        id: "plan", label: "Credits", remainingPercent: 82.1, resetAt: "2026-12-01T00:00:00Z",
        used: { value: 179, unit: "credits" }, limit: { value: 1000, unit: "credits" },
      }],
    };
    const html = renderProvider(provider, usedSelection, NOW);
    expect(html).toContain('<span class="quota-value-current">179</span>');
    expect(html).toContain('<span class="quota-value-limit">1000</span>');
    expect(html).toContain("width:17.90%");
    expect(html).toContain("$12.50 / $50.00");
    expect(html).toContain("width:25.00%");
    expect(html).toContain("Monthly spend 25% used");
    expect(html).not.toContain("quota-benchmark");
    expect(html).toContain(renderBalance(provider.balances[0]));
  });

  test("used mode fills exhausted quotas and keeps the actual amount for an over-limit cap", () => {
    const window = { id: "daily", label: "Daily", remainingPercent: 0, resetAt: "2026-11-24T00:00:00Z" };
    const html = renderWindow(window, usedSelection, NOW);
    expect(html).toContain("width:100.00%");
    expect(html).toContain("state-danger");
    expect(html).not.toContain("quota-benchmark");
    expect(renderWindow({ ...window, remainingPercent: 100 }, usedSelection, NOW)).toContain("width:0.00%");

    const cap = renderCap({ id: "cap", label: "Credits", used: 110, limit: 100, unit: "credits" }, "used");
    expect(cap).toContain("110 / 100");
    expect(cap).toContain("width:100.00%");
  });

  test("missing reset shows a warning tooltip, not a bar", () => {
    const html = renderWindow(
      { id: "x", label: "X", remainingPercent: 40, resetAt: "not-a-date" },
      DEFAULT_SELECTION,
      NOW,
    );
    expect(html).toContain('role="tooltip">Reset time unavailable.');
    expect(html).not.toContain("quota-bar");
  });

  test("caps use a bar without reset or benchmark; balances are text", () => {
    const cap = renderCap({ id: "c", label: "Monthly", used: 12.5, limit: 50, unit: "USD" });
    expect(cap).toContain("no reset");
    expect(cap).not.toContain("quota-benchmark");
    expect(cap).toContain("width:75.00%");
    expect(cap).toContain("$37.50 / $50.00");

    const balance = renderBalance({ id: "b", label: "Credit", value: 25, unit: "USD" });
    expect(balance).toContain("Credit");
    expect(balance).not.toContain("quota-bar");
  });

  test("provider error details and retry time are in a tooltip, expanded or collapsed", () => {
    const provider = {
      ...fixtureSnapshot().providers[1],
      error: { code: "rate_limited" as const, message: "Rate limited.", retryAt: new Date(NOW + 120_000).toISOString() },
    };
    for (const collapsed of [false, true]) {
      const html = renderProvider(provider, DEFAULT_SELECTION, NOW, collapsed);
      expect(html).toContain('role="tooltip">Rate limited. Retry in 2m.');
      expect(html).not.toContain("quota-bar");
    }
  });

  test("Tavily heading uses the decorative brand mark", () => {
    const provider = { ...fixtureSnapshot().providers[0], kind: "tavily" as const, label: "Tavily" };
    const html = renderProvider(provider, DEFAULT_SELECTION, NOW);
    expect(html).toContain(
      '<span class="quota-provider-icon" aria-hidden="true"><span class="quota-provider-logo"><svg class="quota-tavily-mark"',
    );
    expect(html).toMatch(/class="quota-tavily-mark"[^>]*aria-hidden="true"/);
    expect(html).toContain(
      '</svg></span></span><span class="quota-provider-name">Tavily</span>',
    );
    expect(html).toContain('class="quota-provider-chevron"');
  });

  test("an expired window keeps a historical sampled bar and one provider age", () => {
    const provider = {
      ...bridgeProviderFixture(3),
      fetchedAt: "2026-11-23T11:00:00Z",
      windows: [
        { id: "rolling", label: "5h", remainingPercent: 90, resetAt: "2026-11-23T11:59:00Z", durationSeconds: 18_000 },
      ],
    };
    const html = renderProvider(provider, DEFAULT_SELECTION, NOW);
    expect(html).toContain("quota-historical");
    expect(html).toContain('<span class="quota-label">5h</span>');
    expect(html).toContain("width:90.00%");
    expect(html).toContain(">past<");
    expect(html).toContain("The reset time has passed.");
    expect(html.match(/sampled 1h ago\./gi)).toHaveLength(1);
    expect(html).not.toContain("refreshing…");
    expect(html).not.toContain("quota-benchmark");
    expect(html).not.toContain("resets ");
  });

  test("a shorter window resets and expires with a longer window's reset", () => {
    const provider = {
      ...bridgeProviderFixture(3),
      windows: [
        { id: "window-0", label: "5h", remainingPercent: 98, resetAt: "2026-11-23T16:45:00Z", durationSeconds: 18_000 },
        { id: "window-1", label: "7d", remainingPercent: 0, resetAt: "2026-11-23T12:52:00Z", durationSeconds: 604_800 },
      ],
    };
    const html = renderProvider(provider, DEFAULT_SELECTION, NOW);
    expect(html.match(/>52m<\/span>/g)).toHaveLength(2);
    expect(html).not.toContain(">4h 45m<");
    expect(html).toContain("left:95.00%");

    const afterReset = renderProvider(provider, DEFAULT_SELECTION, NOW + 60 * 60_000);
    expect(afterReset.match(/data-historical="true"/g)).toHaveLength(2);
    expect(afterReset.match(/>past<\/span>/g)).toHaveLength(2);

    const collapsed = renderProvider(provider, DEFAULT_SELECTION, NOW, true, "earliest-reset");
    expect(collapsed).toContain('data-collapsed-window="window-0"');
    expect(collapsed).toContain(">52m<");
  });

  test("a waiting provider uses a neutral status instead of a red error", () => {
    const provider = {
      ...fixtureSnapshot().providers[0],
      state: "error" as const,
      windows: [],
      caps: [],
      balances: [],
      fetchedAt: undefined,
      error: {
        code: "provider_error" as const,
        message: "Waiting for the next scheduled refresh.",
      },
    };
    const html = renderProvider(provider, DEFAULT_SELECTION, NOW);
    expect(html).toContain("Waiting for the next scheduled refresh.");
    expect(html).toContain('role="status"');
    expect(html).not.toContain("quota-error");
    expect(html).not.toContain("quota-bar");
  });

  test("an unconfigured provider shows guidance, no bars, and no empty-window claim", () => {
    const provider = {
      ...fixtureSnapshot().providers[0],
      kind: "openrouter" as const,
      label: "OpenRouter",
      state: "unconfigured" as const,
      windows: [],
      caps: [],
      balances: [],
      fetchedAt: undefined,
      error: {
        code: "not_configured" as const,
        message: "Sign in to OpenRouter in OpenCode, then refresh.",
      },
    };
    const html = renderProvider(provider, DEFAULT_SELECTION, NOW);
    expect(html).toContain("Sign in to OpenRouter in OpenCode");
    expect(html).not.toContain("quota-bar");
    expect(html).not.toContain("No quota windows reported.");
    expect(html).not.toContain("Refreshing…");
  });

  test("a stale provider keeps its sample and names the out-of-date reading", () => {
    const provider = {
      ...fixtureSnapshot().providers[0],
      state: "ok" as const,
      fetchedAt: "2026-11-23T11:30:00Z",
      error: {
        code: "provider_error" as const,
        message: "The OpenCode plugin is unavailable; showing the last reading.",
      },
    };
    const html = renderProvider(provider, DEFAULT_SELECTION, NOW);
    expect(html).toContain("quota-bar");
    expect(html).toContain("showing the last reading");
    expect(html).toContain("Last sampled 30m ago.");
    expect(html).not.toContain("Refreshing…");
  });

  test("a raw-value window shows remaining against limit and a reset", () => {
    const html = renderWindow(
      {
        id: "plan",
        label: "Credits",
        remainingPercent: 82.1,
        resetAt: "2026-12-01T00:00:00Z",
        durationSeconds: 30 * 86_400,
        used: { value: 179, unit: "credits" },
        limit: { value: 1000, unit: "credits" },
      },
      DEFAULT_SELECTION,
      NOW,
    );
    expect(html).toContain('<span class="quota-value-current">821</span>');
    expect(html).toContain('<span class="quota-value-limit">1000</span>');
    expect(html).toContain("resets");
    expect(html).toContain("width:82.10%");
    expect(html).not.toContain(">82%<");
  });

  test("hides key credits used while keeping PAYG usage", () => {
    const provider = fixtureSnapshot().providers[0];
    const html = renderProvider(
      {
        ...provider,
        balances: [
          { id: "key-used", label: "Key credits used", value: 179, unit: "credits" },
          { id: "paygo-used", label: "Pay-as-you-go used", value: 0, unit: "units" },
        ],
      },
      DEFAULT_SELECTION,
      NOW,
    );
    expect(html).not.toContain("Key credits used");
    expect(html).toContain("Pay-as-you-go used");
  });

  test("a window error keeps its label and does not hide other windows", () => {
    const html = renderWindow(
      { id: "weekly", label: "7d", error: { code: "bad_response", message: "Usage unavailable." } },
      DEFAULT_SELECTION,
      NOW,
    );
    expect(html).toContain('<span class="quota-label">7d</span>');
    expect(html).toContain('role="tooltip">Usage unavailable.');
    expect(html).toContain("quota-window-error");
    expect(html).not.toContain("quota-bar");
  });

  test("a collapsed provider shows its configured short quota and hides its rows", () => {
    const provider = fixtureSnapshot().providers[0];
    const least = renderProvider(provider, DEFAULT_SELECTION, NOW, true, "least-remaining");
    expect(least).toContain('aria-expanded="false"');
    expect(least).toContain("quota-provider-summary");
    expect(least).toContain(">0%<");
    expect(least).not.toContain("quota-window-rows");
    expect(least).not.toContain("quota-bar");

    const specific = renderProvider(provider, DEFAULT_SELECTION, NOW, true, "daily");
    expect(specific).toContain(">25%<");
    expect(specific).toContain(">12h<");
    const summaryAt = specific.indexOf('class="quota-provider-summary"');
    expect(summaryAt).toBeGreaterThan(specific.indexOf('class="quota-provider-name"'));
    expect(summaryAt).toBeLessThan(specific.indexOf("</button>"));

    const earliest = renderProvider(provider, DEFAULT_SELECTION, NOW, true, "earliest-reset");
    expect(earliest).toContain(">25%<");
  });

  test("a single-window provider falls back to that window when a special mode is saved", () => {
    const provider = {
      ...fixtureSnapshot().providers[0],
      windows: [
        { id: "plan", label: "Credits", remainingPercent: 80, resetAt: "2026-12-01T00:00:00Z" },
      ],
    };
    for (const mode of ["earliest-reset", "least-remaining"]) {
      const html = renderProvider(provider, DEFAULT_SELECTION, NOW, true, mode);
      expect(html).toContain(">80%<");
      expect(html).toContain("Credits");
    }
  });

  test("Tavily's selected PAYG balance shows zero units without a percentage or reset", () => {
    const provider = bridgeProviderFixture(4);
    for (const selection of [DEFAULT_SELECTION, usedSelection]) {
      const html = renderProvider(provider, selection, NOW, true, "balance:paygo-used");
      expect(html).toContain('data-collapsed-balance="paygo-used"');
      expect(html).toContain(">Pay-as-you-go used<");
      expect(html).toContain(">0 units<");
      expect(html).not.toContain("quota-reset");
      expect(html).not.toContain("data-collapsed-window");
    }
    const hidden = { ...DEFAULT_SELECTION, hiddenBalances: [provider.connectionId] };
    expect(renderProvider(provider, hidden, NOW, true, "balance:paygo-used")).toContain('data-collapsed-window="plan"');
  });

  test("a rate-limited cached reading shows a short notice and sample age", () => {
    const provider = {
      ...bridgeProviderFixture(4),
      fetchedAt: new Date(NOW - 4 * 60_000).toISOString(),
      error: { code: "provider_error" as const, message: "Rate limited." },
    };
    expect(renderProvider(provider, DEFAULT_SELECTION, NOW)).toContain("Rate limited. Last sampled 4m ago.");
  });

  test("a cached reading waiting for refresh keeps its quota and shows one notice", () => {
    const message = "Waiting for the next scheduled refresh.";
    const fixture = bridgeProviderFixture(3);
    const provider = {
      ...fixture,
      windows: [...fixture.windows, { ...fixture.windows[0], id: "weekly", label: "7d" }],
      fetchedAt: new Date(NOW - 9 * 60_000).toISOString(),
      error: { code: "provider_error" as const, message },
    };
    const expanded = renderProvider(provider, DEFAULT_SELECTION, NOW);
    expect(expanded.match(/data-historical="true"/g)).toHaveLength(2);
    const collapsed = renderProvider(provider, DEFAULT_SELECTION, NOW, true);
    expect(collapsed).toContain('data-collapsed-window="primary"');
    for (const html of [expanded, collapsed]) {
      expect(html).toContain(`${message} Last sampled 9m ago.`);
      expect(html.split(message)).toHaveLength(2);
      expect(html.match(/sampled 9m ago\./gi)).toHaveLength(1);
    }
  });

  test("a selected cap and a same-ID balance remain distinct summary choices", () => {
    const fixture = fixtureSnapshot().providers[0];
    const provider = {
      ...fixture,
      balances: [{ ...fixture.balances[0], id: fixture.caps[0].id }],
    };
    expect(renderProvider(provider, DEFAULT_SELECTION, NOW, true, "cap:monthly"))
      .toContain('data-collapsed-cap="monthly"');
    expect(renderProvider(provider, DEFAULT_SELECTION, NOW, true, "balance:monthly"))
      .toContain('data-collapsed-balance="monthly"');
  });
  test("a stale window suppresses the benchmark before its old reset", () => {
    const provider = {
      ...bridgeProviderFixture(3),
      error: { code: "provider_error" as const, message: "Bridge unavailable." },
    };
    const html = renderProvider(provider, DEFAULT_SELECTION, NOW);
    expect(html).toContain("data-historical");
    expect(html).toContain("Last sampled");
    expect(html).not.toContain("quota-benchmark");
  });

  test("a collapsed comparison falls back to usable readings before window errors", () => {
    const provider = bridgeProviderFixture(3);
    const failedWindow = {
      id: "failed",
      label: "Unavailable",
      resetAt: provider.windows[0].resetAt,
      error: { code: "bad_response" as const, message: "Usage unavailable." },
    };
    const rendered = renderProvider({
      ...provider, windows: [failedWindow, ...provider.windows],
    }, DEFAULT_SELECTION, NOW, true, "earliest-reset");
    expect(rendered).toContain('data-collapsed-window="primary"');
    expect(rendered).toContain('role="tooltip">Unavailable: Usage unavailable.');
    const balance = renderProvider({
      ...provider,
      windows: [failedWindow],
      balances: [{ id: "credits", label: "Credits", value: 5, unit: "USD" }],
    }, DEFAULT_SELECTION, NOW, true, "earliest-reset");
    expect(balance).toContain('data-collapsed-balance="credits"');
  });

  test("a refreshing provider keeps unexpired bars and spins beside its name", () => {
    const provider = fixtureSnapshot().providers[0];
    const html = renderProvider({ ...provider, refreshing: true }, DEFAULT_SELECTION, NOW);
    expect(html).toContain("quota-bar");
    expect(html).toContain('class="quota-provider-refresh"');
    expect(html).toContain('class="quota-spinner"');
    expect(html).not.toContain("Refreshing…");
    expect(html).not.toContain("quota-row-loading");
    expect(html).not.toContain("Loading quota…");
  });

  test("Azure cost old within its cadence stays live; stale threshold renders historical", () => {
    const azure = {
      ...bridgeProviderFixture(6),
      fetchedAt: new Date(NOW).toISOString(),
    };
    expect(isStaleSample(azure, NOW + 20 * 60_000)).toBe(false);
    expect(isStaleSample(azure, NOW + 2 * 60 * 60_000)).toBe(false);
    for (const elapsed of [20 * 60_000, 2 * 60 * 60_000]) {
      const at = NOW + elapsed;
      for (const resetTime of ["relative", "absolute"] as const) {
        const selection = { ...DEFAULT_SELECTION, resetTime };
        const html = renderProvider(azure, selection, at);
        const expectedShort = formatResetShort(RESET, resetTime, at);
        const expectedFull = formatReset(RESET, resetTime, at);
        const resetDescription = resetTime === "absolute"
          ? `Budget resets on ${expectedFull}`
          : `Budget resets ${expectedFull}`;
        expect(html).not.toContain("quota-historical");
        expect(html).not.toContain("quota-warning-trigger");
        expect(html).toContain('class="quota-benchmark"');
        expect(html).toContain(`<span class="quota-reset" title="${resetDescription}">${expectedShort}</span>`);
        expect(html).toContain(`aria-label="Monthly 50% remaining, $400 remaining of $800 monthly budget, ${resetDescription}"`);
      }
    }

    const staleAt = NOW + AZURE_COST_STALE_AFTER_MS;
    expect(isStaleSample(azure, staleAt)).toBe(true);
    const stale = {
      ...azure,
      error: { code: "provider_error" as const, message: staleMessageFor(azure) },
    };
    const html = renderProvider(stale, DEFAULT_SELECTION, staleAt);
    expect(html).toContain("quota-historical");
    expect(html).toContain('data-historical="true"');
    expect(html).not.toContain('class="quota-benchmark"');
    expect(html).toContain("five hours old");
    expect(html).toContain('<span class="quota-reset" title="Last known reset in 7h">7h</span>');
  });

  test("Azure cached ok row with a 429 error keeps its known future reset countdown", () => {
    const resetAt = "2026-11-24T00:00:00Z";
    const base = bridgeProviderFixture(6);
    const provider = {
      ...base,
      fetchedAt: new Date(NOW - 2 * 60 * 60_000).toISOString(),
      error: {
        code: "provider_error" as const,
        message: "Azure rate limited the cost request. Wait before trying again.",
      },
      windows: [{ ...base.windows[0]!, resetAt }],
    };
    for (const resetTime of ["relative", "absolute"] as const) {
      const selection = { ...DEFAULT_SELECTION, resetTime };
      const html = renderProvider(provider, selection, NOW);
      const short = formatResetShort(resetAt, resetTime, NOW);
      const full = formatReset(resetAt, resetTime, NOW);
      const description = resetTime === "absolute"
        ? `Last known reset on ${full}`
        : `Last known reset ${full}`;
      expect(html).toContain("quota-historical");
      expect(html).toContain('data-historical="true"');
      expect(html).toContain('class="quota-warning-trigger"');
      expect(html).toContain("Azure rate limited the cost request");
      expect(html).not.toContain('class="quota-benchmark"');
      expect(html).toContain(`<span class="quota-reset" title="${description}">${short}</span>`);
      expect(html).not.toContain(">past</span>");
      expect(html).toContain(
        `aria-label="Monthly last sampled 50% remaining. ${description}"`,
      );
    }

    const expired = {
      ...provider,
      windows: [{ ...provider.windows[0]!, resetAt: "2026-11-23T11:00:00Z" }],
    };
    for (const resetTime of ["relative", "absolute"] as const) {
      const html = renderProvider(expired, { ...DEFAULT_SELECTION, resetTime }, NOW);
      expect(html).not.toContain("quota-benchmark");
      expect(html).not.toContain("Last known");
      expect(html).toContain(
        '<span class="quota-reset" title="The reset time has passed.">past</span>',
      );
      expect(html).toContain(
        'aria-label="Monthly last sampled 50% remaining. The reset time has passed."',
      );
    }
  });

  test("non-Azure historical windows retain known reset countdown with last-known context", () => {
    const base = bridgeProviderFixture(3);
    const resetAt = base.windows[0]!.resetAt!;
    const provider = {
      ...base,
      fetchedAt: new Date(NOW - 60_000).toISOString(),
      error: { code: "provider_error" as const, message: "Bridge unavailable." },
    };
    for (const resetTime of ["relative", "absolute"] as const) {
      const selection = { ...DEFAULT_SELECTION, resetTime };
      const html = renderProvider(provider, selection, NOW);
      const short = formatResetShort(resetAt, resetTime, NOW);
      const full = formatReset(resetAt, resetTime, NOW);
      const description = resetTime === "absolute"
        ? `Last known reset on ${full}`
        : `Last known reset ${full}`;
      expect(html).toContain("quota-historical");
      expect(html).toContain('data-historical="true"');
      expect(html).not.toContain("quota-benchmark");
      expect(html).toContain(`<span class="quota-reset" title="${description}">${short}</span>`);
      expect(html).not.toContain(">past</span>");
      expect(html).toContain(
        `aria-label="5h last sampled 70% remaining. ${description}"`,
      );
    }
    const collapsed = renderProvider(provider, DEFAULT_SELECTION, NOW, true, "primary");
    expect(collapsed).toContain('data-collapsed-window="primary"');
    expect(collapsed).toContain(">12h<");
    expect(collapsed).toContain("Last known reset in 12h");

    const unknownReset = {
      ...provider,
      windows: [{ ...base.windows[0]!, resetAt: undefined }],
    };
    const unknownHtml = renderProvider(unknownReset, DEFAULT_SELECTION, NOW);
    expect(unknownHtml).toContain("quota-historical");
    expect(unknownHtml).toContain('<span class="quota-reset"></span>');
    expect(unknownHtml).not.toContain("Last known");
    expect(unknownHtml).not.toContain(">past</span>");
    expect(unknownHtml).toContain('aria-label="5h last sampled 70% remaining"');
  });

  test("provider notes use header info disclosure without hiding actionable warnings", () => {
    const base = fixtureSnapshot().providers[0];
    const note = "Provider note details.";
    const ok = renderProvider({ ...base, note }, DEFAULT_SELECTION, NOW);
    expect(ok).toContain('class="quota-info-trigger"');
    expect(ok).toContain('aria-label="About Fixture data"');
    expect(ok).toContain(`role="tooltip">${note}</span>`);
    expect(ok).toContain("<h3>");
    expect(ok).not.toContain("quota-window-status");

    const stale = renderProvider({
      ...base,
      note,
      error: { code: "provider_error" as const, message: "Provider is stale." },
    }, DEFAULT_SELECTION, NOW);
    expect(stale).toContain('class="quota-info-trigger"');
    expect(stale).toContain('class="quota-warning-trigger"');
    expect(stale).toContain('role="tooltip">Provider is stale. Last sampled just now.</span>');
    expect(stale.match(/role="tooltip"/g)).toHaveLength(2);
  });
});
