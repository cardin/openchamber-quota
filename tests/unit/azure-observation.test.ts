import { describe, expect, test } from "bun:test";
import { azureObservation, observeAzure } from "../../src/opencode-plugin/azure-observation.ts";
import type { AzureResponseEvent } from "../../src/opencode-plugin/azure-observation.ts";
import type { ProviderSnapshot } from "../../src/core/types.ts";
import { DEFAULT_SELECTION } from "../../src/core/types.ts";
import { renderProvider } from "../../src/section/view/window.ts";
import { buildStatusSummary } from "../../src/section/summary.ts";

const now = Date.parse("2026-12-30T00:00:00Z");
const url = "https://synthetic-resource.openai.azure.com/openai/v1/responses";
const tokenHeaders = {
  "x-ratelimit-limit-tokens": "1000",
  "x-ratelimit-remaining-tokens": "250",
};
const requestHeaders = {
  "x-ratelimit-limit-requests": "60",
  "x-ratelimit-remaining-requests": "0",
};

const event = (headers: HeadersInit, options: { url?: string; status?: number; providerID?: string; kind?: string } = {}) => ({
  kind: options.kind ?? "primary",
  model: { providerID: options.providerID ?? "azure", id: "hidden-deployment" },
  response: { headers: new Headers(headers), status: options.status ?? 200, url: options.url ?? url },
});

describe("passive Azure quota observation", () => {
  test("uses only complete numeric pairs and explicit reset units", () => {
    const snapshot = azureObservation(event({
      ...tokenHeaders,
      ...requestHeaders,
      "x-ratelimit-reset-tokens": "24000ms",
      "x-ratelimit-reset-requests": "10",
      "retry-after-ms": "2000",
      "x-resource-id": "hidden-resource",
    }), now);

    expect(snapshot?.fetchedAt).toBe(new Date(now).toISOString());
    expect(snapshot?.windows).toEqual([
      {
        id: "tokens", label: "Tokens", remainingPercent: 25,
        used: { value: 750, unit: "tokens" }, limit: { value: 1000, unit: "tokens" },
        resetAt: new Date(now + 24_000).toISOString(),
      },
      {
        id: "requests", label: "Requests", remainingPercent: 0,
        used: { value: 60, unit: "requests" }, limit: { value: 60, unit: "requests" },
      },
    ]);
    expect(JSON.stringify(snapshot)).not.toContain("hidden-");
  });

  test.each(["0", "-1", "Infinity", "1e2", "9, 10", "9007199254740992", "1.5"])(
    "ignores invalid or unbounded limit %s",
    (limit) => {
      expect(azureObservation(event({
        ...tokenHeaders, "x-ratelimit-limit-tokens": limit,
      }), now)).toBeUndefined();
    },
  );

  test.each(["-1", "", "nan", "1001", "1.5"])(
    "ignores invalid remaining amount %s",
    (remaining) => {
      expect(azureObservation(event({
        ...tokenHeaders, "x-ratelimit-remaining-tokens": remaining,
      }), now)).toBeUndefined();
    },
  );

  test("requires recognized Azure HTTPS primary traffic regardless of header names", () => {
    for (const scenario of [
      { kind: "title" }, { kind: "compaction" }, { providerID: "openai" }, { status: 401 },
      { url: "" }, { url: "http://a.openai.azure.com/" }, { url: "https://a.openai.azure.com.evil.test/" },
      { url: "https://custom.example/azure" }, { url: "https://a.openai.azure.com:8443/" },
    ]) {
      expect(azureObservation(event(tokenHeaders, scenario), now)).toBeUndefined();
    }
    expect(azureObservation(event(requestHeaders, {
      status: 429, url: "https://a.services.ai.azure.com/models/chat/completions",
    }), now)?.windows[0]?.remainingPercent).toBe(0);
  });

  test("uses the original request for wrapped native responses without trusting custom targets", () => {
    const wrapped = event(tokenHeaders, { url: "" });
    expect(azureObservation({ ...wrapped, request: { url } }, now)?.windows).toHaveLength(1);
    expect(azureObservation({ ...wrapped, request: { url: "https://local.example/responses" } }, now)).toBeUndefined();
    expect(azureObservation({
      ...event(tokenHeaders, { url: "https://redirect.example/responses" }), request: { url },
    }, now)).toBeUndefined();
  });

  test("tracks a native model through Request replacement and ignores delayed or unrelated responses", async () => {
    const oldRequest = { url: "https://first.openai.azure.com/openai/v1/responses" };
    const newRequest = { url: "https://second.openai.azure.com/openai/v1/responses" };
    const written: ProviderSnapshot[] = [];
    type Fixture = AzureResponseEvent & { request: { url: string } };
    const handlers = new Map<string, (input: Fixture) => void>();
    await observeAzure({
      hook: async (kind, handler, options) => {
        expect(options.providerID).toBe("azure");
        handlers.set(kind, handler);
      },
    }, ({ sample }) => written.push(sample), () => now);
    const older = { ...event(tokenHeaders, { url: "" }), request: oldRequest };
    const newer = { ...event(requestHeaders, { url: "" }), request: newRequest };
    handlers.get("http.request")!(older);
    handlers.get("http.request")!(newer);
    handlers.get("http.response")!({ ...newer, model: { ...newer.model } });
    handlers.get("http.response")!({ ...newer, kind: "title" });
    expect(written).toHaveLength(0);
    handlers.get("http.response")!({ ...newer, request: { ...newRequest } });
    expect(written).toHaveLength(1);
    handlers.get("http.response")!(older);
    expect(written).toHaveLength(1);
    expect(written[0].windows.map((window) => window.id)).toEqual(["requests"]);
  });

  test("does not combine overlapping responses when the host reuses a model object", async () => {
    type Fixture = AzureResponseEvent & { request: { url: string } };
    const handlers = new Map<string, (input: Fixture) => void>();
    const seen: unknown[] = [];
    await observeAzure({
      hook: async (kind, handler) => { handlers.set(kind, handler); },
    }, (sample) => seen.push(sample), () => now);
    const first = { ...event(tokenHeaders), request: { url } };
    const second = { ...event(requestHeaders), model: first.model, request: { url } };
    for (const input of [first, second]) handlers.get("http.request")!(input);
    for (const input of [second, first]) handlers.get("http.response")!(input);
    expect(seen).toHaveLength(0);
    handlers.get("http.request")!(first);
    handlers.get("http.response")!(first);
    expect(seen).toHaveLength(1);
  });

  test("shows unknown reset amounts as history without replacing a fresh folded summary", () => {
    const sample = azureObservation(event(tokenHeaders), now)!;
    const selection = DEFAULT_SELECTION;
    const html = renderProvider(sample, selection, now + 70_000);
    expect(html).toContain('data-historical="true"');
    expect(html).toContain("250 / 1000");
    expect(html).toContain("Reset time unavailable.");
    expect(html).toContain("Last sampled 1m ago.");
    expect(html).not.toContain("Even-use benchmark");
    expect(buildStatusSummary({
      version: 1, generatedAt: sample.fetchedAt!, providers: [sample],
    }, selection, now)).toBeNull();
  });
});
