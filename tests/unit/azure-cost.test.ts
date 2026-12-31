import { describe, expect, test } from "bun:test";
import { HttpError, RETRY_AFTER_HEADERS } from "../../src/core/http-error.ts";
import { AZURE_COST } from "../../src/core/bridge.ts";
import { formatReset, formatResetShort } from "../../src/core/normalize.ts";
import { DEFAULT_SELECTION } from "../../src/core/types.ts";
import { okEntry, toProviderError } from "../../src/opencode-plugin/fetch.ts";
import { requestJson } from "../../src/opencode-plugin/http.ts";
import { renderProvider } from "../../src/section/view/window.ts";
import { renderProviderStatus as renderSettingsProviders } from "../../src/section/view/providers.ts";
import {
  AZURE_CLIENT_TYPE,
  azureCostFingerprint,
  fetchAzureCostBudget,
  getAzureArmToken,
  getDefaultAzureSubscription,
  resolveAzureCostScope,
} from "../../src/providers/azure-cost.ts";
import type { AdapterContext } from "../../src/providers/types.ts";

const subscriptionId = "20000000-0000-4000-8000-000000000001";
const now = Date.UTC(2026, 11, 30, 12);
const token = async () => "synthetic-token";
const scope = { subscriptionId };
const budgetUrl = `https://management.azure.com/subscriptions/${subscriptionId}/providers/Microsoft.Consumption/budgets?api-version=2023-05-01`;
const costUrl = `https://management.azure.com/subscriptions/${subscriptionId}/providers/Microsoft.CostManagement/query?api-version=2026-06-01`;

const budgetRecord = (overrides: Record<string, unknown> = {}, props: Record<string, unknown> = {}) => ({
  id: "/subscriptions/private-id/providers/Microsoft.Consumption/budgets/private-budget",
  name: "private-budget",
  properties: {
    amount: 800,
    category: "Cost",
    currentSpend: { amount: 999.99, unit: "USD" },
    timeGrain: "Monthly",
    timePeriod: { startDate: "2026-10-01T00:00:00Z", endDate: "2027-10-30T00:00:00Z" },
    ...props,
  },
  ...overrides,
});

const costResponse = (rows: unknown[][], columns = ["PreTaxCost", "UsageDate", "Currency"], nextLink?: string) => ({
  properties: {
    columns: columns.map((name) => ({ name, type: name === "PreTaxCost" ? "Number" : "String" })),
    rows,
    ...(nextLink ? { nextLink } : {}),
  },
});

const context = (
  requestJson: AdapterContext["requestJson"],
  nowMs = now,
  extra: Partial<AdapterContext> = {},
): AdapterContext => ({
  now: () => nowMs,
  requestJson,
  dataDir: "",
  ...extra,
});

describe("Azure cost and budget", () => {
  test("reads the unique monthly cost budget and sums actual month-to-date cost", async () => {
    const calls: Array<{ url: string; options: unknown }> = [];
    const result = await fetchAzureCostBudget(scope, context(async (url, options) => {
      calls.push({ url, options });
      if (url === budgetUrl) return { status: 200, body: { value: [budgetRecord()] } };
      if (url === costUrl) {
        return {
          status: 200,
          body: costResponse([[500.057684, 20261229, "USD"], [26, 20261230, "USD"]]),
        };
      }
      throw new Error("unexpected URL");
    }), token);
    expect(calls.map((call) => call.url)).toEqual([budgetUrl, costUrl]);
    expect(AZURE_CLIENT_TYPE).toBe("openchamber-quota");
    expect(calls[0].options).toMatchObject({
      headers: {
        Authorization: "Bearer synthetic-token",
        Accept: "application/json",
        ClientType: AZURE_CLIENT_TYPE,
      },
    });
    expect(calls[1].options).toMatchObject({
      method: "POST",
      headers: {
        Authorization: "Bearer synthetic-token",
        Accept: "application/json",
        "Content-Type": "application/json",
        ClientType: AZURE_CLIENT_TYPE,
      },
    });
    expect(JSON.parse((calls[1].options as { body: string }).body)).toEqual({
      type: "ActualCost",
      timeframe: "MonthToDate",
      dataset: {
        granularity: "Daily",
        aggregation: { totalCost: { name: "PreTaxCost", function: "Sum" } },
      },
    });
    expect(result.windows).toHaveLength(1);
    const window = result.windows[0]!;
    expect(window).toMatchObject({
      id: "monthly-budget",
      label: "Monthly",
      resetAt: "2027-01-01T00:00:00.000Z",
      durationSeconds: 31 * 86_400,
      used: { value: 526.057684, unit: "USD" },
      limit: { value: 800, unit: "USD" },
    });
    expect(window.remainingPercent).toBeCloseTo(34.2427895, 5);
    expect(result.note).toBe("Azure cost data can lag by 12–24 hours. Recent spending may be missing.");
    expect(JSON.stringify(result)).not.toContain("private-id");
    expect(JSON.stringify(result)).not.toContain("private-budget");
    expect(JSON.stringify(result)).not.toContain("999.99");
  });

  test("renders compact spend, budget, reset and header disclosure in the Azure Foundry row", async () => {
    const result = await fetchAzureCostBudget(scope, context(async (url) => ({
      status: 200,
      body: url === budgetUrl
        ? { value: [budgetRecord()] }
        : costResponse([[526.057684, 20261230, "USD"]]),
    })), token);
    const provider = okEntry(AZURE_COST, result, now);
    const html = renderProvider(provider, DEFAULT_SELECTION, now);
    expect(html).toContain("Azure Foundry");
    expect(html).toContain('<span class="quota-label">Monthly</span>');
    expect(html).not.toContain("Monthly budget");
    expect(html).toContain('<button type="button" class="quota-info-trigger"');
    expect(html).toContain('aria-label="About Azure cost data"');
    expect(html).toContain('role="tooltip">Azure cost data can lag by 12–24 hours. Recent spending may be missing.</span>');
    expect(html).not.toContain("quota-window-status");
    expect(html).toContain('<span class="quota-value-current">$273.94</span>');
    expect(html).toContain('<span class="quota-value-limit">$800</span>');
    expect(html).not.toContain("$800.00");
    expect(html).toContain('title="$273.94 remaining of $800 monthly budget"');
    expect(html).toContain('<span class="quota-reset" title="Budget resets in 1d 12h">1d 12h</span>');
    expect(html).toContain('role="img" aria-label="Monthly 34% remaining, $273.94 remaining of $800 monthly budget, Budget resets in 1d 12h"');
    expect(html).toContain("34%");
    expect(html).toContain('class="quota-benchmark"');
    const used = renderProvider(provider, { ...DEFAULT_SELECTION, quotaDisplay: "used" }, now);
    expect(used).toContain('<span class="quota-value-current">$526.06</span>');
    expect(used).toContain('<span class="quota-value-limit">$800</span>');
    expect(used).not.toContain("526.06 / 800.00");
    expect(used).toContain('title="$526.06 spent of $800 monthly budget"');
    expect(used).toContain("66% used, $526.06 spent of $800 monthly budget");
    const settings = renderSettingsProviders({
      version: 1, generatedAt: new Date(now).toISOString(), providers: [provider],
    });
    expect(settings).toContain("Azure CLI sign-in");
    expect(settings).toContain("Based on Azure Cost Management actual costs. Updates may lag by 12–24 hours.");
  });

  test("keeps cents only when present and respects absolute reset presentation", async () => {
    const withCents = okEntry(AZURE_COST, {
      windows: [{
        id: "monthly-budget", label: "Monthly budget", remainingPercent: 60,
        resetAt: "2027-01-01T00:00:00.000Z", durationSeconds: 31 * 86_400,
        used: { value: 40.5, unit: "USD" }, limit: { value: 100.5, unit: "USD" },
      }],
      caps: [],
      balances: [],
    }, now);
    const remaining = renderProvider(withCents, DEFAULT_SELECTION, now);
    expect(remaining).toContain('<span class="quota-label">Monthly</span>');
    expect(remaining).not.toContain("Monthly budget");
    expect(remaining).toContain('<span class="quota-value-current">$60</span>');
    expect(remaining).toContain('<span class="quota-value-limit">$100.50</span>');
    expect(remaining).toContain('title="$60 remaining of $100.50 monthly budget"');
    expect(remaining).toContain('<span class="quota-reset" title="Budget resets in 1d 12h">1d 12h</span>');

    const resetAt = "2027-01-01T00:00:00.000Z";
    const absolute = renderProvider(withCents, { ...DEFAULT_SELECTION, resetTime: "absolute" }, now);
    const absoluteShort = formatResetShort(resetAt, "absolute", now);
    const absoluteFull = formatReset(resetAt, "absolute", now);
    expect(absolute).toContain(`<span class="quota-reset" title="Budget resets on ${absoluteFull}">${absoluteShort}</span>`);
    expect(absolute).toContain(`aria-label="Monthly 60% remaining, $60 remaining of $100.50 monthly budget, Budget resets on ${absoluteFull}"`);
    expect(absolute).not.toContain('title="Budget resets in 1d 12h"');
    const used = renderProvider(withCents, { ...DEFAULT_SELECTION, quotaDisplay: "used" }, now);
    expect(used).toContain('title="$40.50 spent of $100.50 monthly budget"');
  });

  test("selects unique unfiltered monthly budget across pages and ignores filtered, usage and expired budgets", async () => {
    const next = `${budgetUrl}&%24skiptoken=second`;
    const calls: string[] = [];
    const result = await fetchAzureCostBudget(scope, context(async (url) => {
      calls.push(url);
      if (url === budgetUrl) {
        return {
          status: 200,
          body: {
            value: [
              budgetRecord({}, { amount: 1000, filter: { dimensions: { name: "ResourceGroup", operator: "In", values: ["rg"] } } }),
              budgetRecord({}, { amount: 900, category: "Usage" }),
              budgetRecord({}, { amount: 700, timeGrain: "Quarterly" }),
              budgetRecord({}, { timePeriod: { startDate: "2025-01-01T00:00:00Z", endDate: "2025-12-31T00:00:00Z" } }),
            ],
            nextLink: next,
          },
        };
      }
      if (url === next) {
        return { status: 200, body: { value: [budgetRecord({}, { amount: 800 })] } };
      }
      if (url === costUrl) return { status: 200, body: costResponse([[400, 20261230, "USD"]]) };
      throw new Error("unexpected URL");
    }), token);
    expect(calls.slice(0, 2)).toEqual([budgetUrl, next]);
    expect(result.windows[0]?.limit).toEqual({ value: 800, unit: "USD" });
    expect(result.windows[0]?.remainingPercent).toBe(50);
  });

  test("accepts active open-ended monthly budgets with omitted or null endDate", async () => {
    for (const timePeriod of [
      { startDate: "2026-10-01T00:00:00Z" },
      { startDate: "2026-10-01T00:00:00Z", endDate: null },
    ]) {
      const result = await fetchAzureCostBudget(scope, context(async (url) => ({
        status: 200,
        body: url === budgetUrl
          ? { value: [budgetRecord({}, { timePeriod })] }
          : costResponse([[400, 20261230, "USD"]]),
      })), token);
      expect(result.windows[0]).toMatchObject({
        limit: { value: 800, unit: "USD" },
        remainingPercent: 50,
      });
    }
  });

  test("sends the stable ClientType header on every budget and cost page", async () => {
    const budgetNext = `${budgetUrl}&%24skiptoken=budget-page-2`;
    const costNext = `${costUrl}&%24skiptoken=cost-page-2`;
    const seen: Array<Record<string, string>> = [];
    const requestJsonStub: AdapterContext["requestJson"] = async (url, options) => {
      seen.push({ ...(options.headers ?? {}) });
      if (url === budgetUrl) return { status: 200, body: { value: [], nextLink: budgetNext } };
      if (url === budgetNext) return { status: 200, body: { value: [budgetRecord()] } };
      if (url === costUrl) return { status: 200, body: costResponse([], undefined, costNext) };
      if (url === costNext) return { status: 200, body: costResponse([[100, 20261230, "USD"]]) };
      throw new Error("unexpected URL");
    };
    const result = await fetchAzureCostBudget(scope, context(requestJsonStub), token);
    expect(result.windows[0]?.used?.value).toBe(100);
    expect(seen).toHaveLength(4);
    for (const headers of seen) {
      expect(headers.ClientType).toBe(AZURE_CLIENT_TYPE);
      expect(headers.Authorization).toBe("Bearer synthetic-token");
      expect(headers.Accept).toBe("application/json");
    }
  });

  test("surfaces synthetic 429s with every throttle header through the real transport", async () => {
    const originalFetch = globalThis.fetch;
    const retryDate = "2026-12-31T12:34:56.000Z";
    try {
      for (const header of RETRY_AFTER_HEADERS) {
        globalThis.fetch = ((input: URL | RequestInfo, init?: RequestInit) => {
          const url = String(input);
          const requestHeaders = new Headers(init?.headers);
          if (url.includes("/Microsoft.Consumption/budgets")) {
            expect(requestHeaders.get("ClientType")).toBe(AZURE_CLIENT_TYPE);
            return Promise.resolve(new Response(JSON.stringify({ value: [budgetRecord()] }), {
              status: 200,
              headers: { "content-type": "application/json" },
            }));
          }
          if (url.includes("/Microsoft.CostManagement/query")) {
            expect(init?.method).toBe("POST");
            expect(requestHeaders.get("ClientType")).toBe(AZURE_CLIENT_TYPE);
            expect(requestHeaders.get("Content-Type")).toBe("application/json");
            return Promise.resolve(new Response("throttled", {
              status: 429,
              headers: { [header]: "Thu, 31 Dec 2026 12:34:56 GMT" },
            }));
          }
          throw new Error("unexpected request");
        }) as typeof fetch;
        const failure = await fetchAzureCostBudget(scope, context(requestJson), token)
          .catch((caught) => caught);
        expect(failure).toBeInstanceOf(HttpError);
        expect(failure).toMatchObject({
          code: "rate_limited",
          status: 429,
          retryAt: retryDate,
          message: "Azure rate limited the cost request. Wait before trying again.",
        });
        expect(JSON.stringify(failure)).not.toContain(header);
      }
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  test("follows validated cost pagination and adds pages without exposing IDs", async () => {
    const next = `${costUrl}&%24skiptoken=page2`;
    let costPages = 0;
    const result = await fetchAzureCostBudget(scope, context(async (url) => {
      if (url === budgetUrl) return { status: 200, body: { value: [budgetRecord()] } };
      if (url === costUrl) {
        costPages++;
        return { status: 200, body: costResponse([[100, 20261228, "USD"]], undefined, next) };
      }
      if (url === next) {
        costPages++;
        return { status: 200, body: costResponse([[300, 20261230, "USD"]]) };
      }
      throw new Error("unexpected URL");
    }), token);
    expect(costPages).toBe(2);
    expect(result.windows[0]?.used?.value).toBe(400);
  });

  test("rejects foreign, cross-scope, repeated and extra-parameter continuation links", async () => {
    for (const bad of [
      "https://evil.example/query",
      `${budgetUrl.replace("Microsoft.Consumption", "Microsoft.Other")}&%24skiptoken=x`,
      budgetUrl,
      `${budgetUrl}&%24skiptoken=x&extra=1`,
    ]) {
      await expect(fetchAzureCostBudget(scope, context(async (url) => {
        if (url === budgetUrl) return { status: 200, body: { value: [budgetRecord()], nextLink: bad } };
        throw new Error("unexpected URL");
      }), token)).rejects.toMatchObject({ code: "bad_response" });
    }
  });

  test.each([
    ["zero budgets", [], "No subscription budget"],
    ["only filtered", [budgetRecord({}, { filter: { dimensions: { name: "ResourceGroup", operator: "In", values: ["rg"] } } })], "No unfiltered monthly cost budget"],
    ["multiple unfiltered", [budgetRecord({}, { amount: 700 }), budgetRecord({}, { amount: 800 })], "Multiple unfiltered monthly cost budgets"],
    ["invalid amount", [budgetRecord({}, { amount: 0 })], "no usable amount"],
    ["missing currency", [budgetRecord({}, { currentSpend: { amount: 10 } })], "no usable currency"],
    ["invalid endDate", [budgetRecord({}, { timePeriod: { startDate: "2026-10-01T00:00:00Z", endDate: "not-a-date" } })], "invalid period"],
  ])("reports actionable %s errors", async (_name, budgets, message) => {
    let costCalls = 0;
    const error = await fetchAzureCostBudget(scope, context(async (url) => {
      if (url === budgetUrl) return { status: 200, body: { value: budgets } };
      costCalls++;
      return { status: 200, body: costResponse([[1, 20261230, "USD"]]) };
    }), token).catch((caught) => caught);
    expect(error).toBeInstanceOf(HttpError);
    expect(error.code).toBe("bad_response");
    expect(error.message).toContain(message);
    expect(costCalls).toBe(0);
  });

  test("handles empty current month, multiple currencies, mismatched currency and malformed rows", async () => {
    const baseBudget = async (url: string) => ({
      status: 200,
      body: url === budgetUrl ? { value: [budgetRecord()] } : costResponse([]),
    });
    await expect(fetchAzureCostBudget(scope, context(baseBudget), token))
      .rejects.toMatchObject({ code: "bad_response", message: expect.stringContaining("has not reported any month-to-date cost") });

    await expect(fetchAzureCostBudget(scope, context(async (url) => ({
      status: 200,
      body: url === budgetUrl ? { value: [budgetRecord()] } : costResponse([[10, 20261230, "USD"], [5, 20261230, "EUR"]]),
    })), token)).rejects.toMatchObject({ message: expect.stringContaining("multiple currencies") });

    await expect(fetchAzureCostBudget(scope, context(async (url) => ({
      status: 200,
      body: url === budgetUrl ? { value: [budgetRecord()] } : costResponse([[10, 20261230, "EUR"]]),
    })), token)).rejects.toMatchObject({ message: expect.stringContaining("does not match") });

    await expect(fetchAzureCostBudget(scope, context(async (url) => ({
      status: 200,
      body: url === budgetUrl ? { value: [budgetRecord()] } : costResponse([[null, 20261230, "USD"]]),
    })), token)).rejects.toMatchObject({ code: "bad_response" });

    await expect(fetchAzureCostBudget(scope, context(async (url) => ({
      status: 200,
      body: url === budgetUrl ? { value: [budgetRecord()] } : { properties: { columns: [{ name: "Currency" }], rows: [] } },
    })), token)).rejects.toMatchObject({ code: "bad_response" });
  });

  test("supports non-USD currency and computes reset for a short month", async () => {
    const febNow = Date.UTC(2027, 1, 10, 12);
    const result = await fetchAzureCostBudget(scope, context(async (url) => ({
      status: 200,
      body: url === budgetUrl
        ? { value: [budgetRecord({}, { currentSpend: { amount: 1, unit: "EUR" } })] }
        : costResponse([[400, 20270210, "EUR"]]),
    }), febNow), token);
    expect(result.windows[0]).toMatchObject({
      resetAt: "2027-03-01T00:00:00.000Z",
      durationSeconds: 28 * 86_400,
      used: { value: 400, unit: "EUR" },
      limit: { value: 800, unit: "EUR" },
    });
    const provider = okEntry(AZURE_COST, result, febNow);
    const html = renderProvider(provider, DEFAULT_SELECTION, febNow);
    expect(html).toContain('<span class="quota-value-current">400</span>');
    expect(html).toContain('<span class="quota-value-limit">800 EUR</span>');
    expect(html).not.toContain("400.00 / 800.00 EUR");
    expect(html).toContain('title="400 EUR remaining of 800 EUR monthly budget"');
  });

  test("maps Azure HTTP failures to sanitized actionable errors and preserves Retry-After", async () => {
    const cases: Array<[HttpError, string, string]> = [
      [new HttpError("auth", "The provider rejected the credential.", 401), "auth", "az login"],
      [new HttpError("auth", "The provider rejected the credential.", 403), "auth", "Cost Management Reader"],
      [new HttpError("provider_error", "HTTP 404", 404), "provider_error", "Verify the Azure CLI"],
      [new HttpError("rate_limited", "Rate limited.", 429, "2026-12-30T01:00:00.000Z"), "rate_limited", "rate limited"],
      [new HttpError("provider_error", "HTTP 503", 503), "provider_error", "temporarily unavailable"],
    ];
    for (const [failure, code, text] of cases) {
      const error = await fetchAzureCostBudget(scope, context(async () => { throw failure; }), token)
        .catch((caught) => caught);
      expect(error).toBeInstanceOf(HttpError);
      expect(error.code).toBe(code);
      expect(error.message).toContain(text);
      if (failure.status === 429) expect(error.retryAt).toBe("2026-12-30T01:00:00.000Z");
    }
    const missing = await fetchAzureCostBudget(scope, context(async () => ({ status: 200, body: {} })), token)
      .catch((caught) => caught);
    expect(missing.code).toBe("bad_response");
  });

  test("resolves the signed-in Azure CLI default subscription without exposing it", async () => {
    const calls: Array<{ command: string; args: string[]; timeout: number }> = [];
    const result = await resolveAzureCostScope({
      now: () => now,
      run: async (command, args, options) => {
        calls.push({ command, args, timeout: options.timeout });
        return ` ${subscriptionId}\r\n`;
      },
    });
    expect(result).toEqual({ kind: "ready", scope: { subscriptionId } });
    expect(calls).toEqual([{
      command: "az",
      args: ["account", "show", "--query", "id", "--output", "tsv", "--only-show-errors"],
      timeout: 8_000,
    }]);
    expect(azureCostFingerprint(subscriptionId)).toBe(azureCostFingerprint(subscriptionId.toUpperCase()));
    expect(azureCostFingerprint(subscriptionId)).not.toContain(subscriptionId);

    const windows: string[][] = [];
    const winResult = await resolveAzureCostScope({
      now: () => now,
      platform: "win32",
      run: async (command, args) => {
        expect(command).toBe("cmd.exe");
        windows.push(args);
        return `${subscriptionId}\r\n`;
      },
    });
    expect(winResult).toEqual({ kind: "ready", scope: { subscriptionId } });
    expect(windows[0]).toEqual([
      "/d", "/s", "/c", "az", "account", "show", "--query", "id", "--output", "tsv", "--only-show-errors",
    ]);
  });

  test("treats missing CLI and no signed-in account as unconfigured", async () => {
    for (const [platform, failure] of [
      ["linux", { code: "ENOENT" }],
      ["win32", { stderr: "'az' is not recognized as an internal or external command" }],
      ["linux", { stderr: "ERROR: Please run 'az login' to setup account." }],
      ["linux", { stderr: "No accounts were found." }],
    ] as const) {
      const result = await resolveAzureCostScope({
        platform,
        run: async () => { throw failure; },
      });
      expect(result).toEqual({ kind: "unconfigured" });
    }
  });

  test("maps other account discovery failures to sanitized errors", async () => {
    for (const [failure, code, text] of [
      [{ stderr: "AADSTS: private-account. Please run 'az login'." }, "auth", "az login"],
      [{ stderr: "No subscription was found for private-account" }, "auth", "select a default Azure subscription"],
      [{ stderr: "unexpected private-account" }, "provider_error", "default subscription"],
      [{ killed: true }, "timeout", "timed out"],
    ] as const) {
      const result = await resolveAzureCostScope({
        now: () => now,
        run: async () => { throw failure; },
      });
      expect(result.kind).toBe("invalid");
      if (result.kind === "invalid") {
        expect(result.error.code).toBe(code);
        expect(result.error.message).toContain(text);
        expect(result.error.message).not.toContain("private-account");
      }
    }
    const malformed = await resolveAzureCostScope({
      now: () => now,
      run: async () => "private-not-a-uuid\n",
    });
    expect(malformed.kind).toBe("invalid");
    if (malformed.kind === "invalid") {
      expect(malformed.error.message).not.toContain("private-not-a-uuid");
    }
    let called = false;
    const expired = await resolveAzureCostScope({
      now: () => 100,
      deadlineAt: 100,
      run: async () => { called = true; return subscriptionId; },
    });
    expect(expired).toMatchObject({ kind: "invalid", error: { code: "timeout" } });
    expect(called).toBe(false);
    const controller = new AbortController();
    controller.abort();
    const aborted = await resolveAzureCostScope({
      now: () => now,
      signal: controller.signal,
      run: async () => { called = true; return subscriptionId; },
    });
    expect(aborted).toMatchObject({ kind: "invalid", error: { code: "timeout" } });
    expect(called).toBe(false);
  });

  test("gets a bounded ARM token with the safe Windows launch pattern", async () => {
    const calls: string[][] = [];
    const value = await getAzureArmToken(scope, context(async () => ({ status: 0, body: null })), async (command, args) => {
      expect(command).toBe("cmd.exe");
      calls.push(args);
      return "synthetic.token_==\n";
    }, "win32");
    expect(value).toBe("synthetic.token_==");
    expect(calls[0]).toEqual([
      "/d", "/s", "/c", "az", "account", "get-access-token", "--subscription", subscriptionId,
      "--resource", "https://management.azure.com/", "--query", "accessToken", "--output", "tsv", "--only-show-errors",
    ]);
    await expect(getDefaultAzureSubscription({ now: () => now }, async () => "not-a-uuid"))
      .rejects.toMatchObject({ code: "auth" });
  });

  test("sanitizes token CLI failures and timeout", async () => {
    for (const [failure, code] of [
      [{ code: "ENOENT" }, "auth"],
      [{ stderr: "Please run 'az login'" }, "auth"],
      [{ killed: true }, "timeout"],
    ] as const) {
      const error = await getAzureArmToken(scope, context(async () => ({ status: 0, body: null })), async () => {
        throw failure;
      }).catch((caught) => caught);
      expect(error).toBeInstanceOf(HttpError);
      expect(error.code).toBe(code);
      expect(error.message).not.toContain("az login'");
    }
    const map = toProviderError(new HttpError("auth", "Azure denied the cost or budget read."));
    expect(map).toEqual({
      code: "auth",
      message: "Azure denied the cost or budget read.",
    });
  });
});
