import { describe, expect, test } from "bun:test";
import { HttpError } from "../../src/core/http-error.ts";
import type { HttpOptions } from "../../src/core/http-error.ts";
import {
  allocationScope, allocationScopeFingerprint, fetchAzureAllocation, getAzureArmToken,
} from "../../src/providers/azure-allocation.ts";

const subscriptionId = "00000000-0000-4000-8000-000000000000";
const region = "eastus2";
const meter = "OpenAI.GlobalStandard.gpt-4o";
const another = "AIServices.GlobalStandard.example";
const now = () => 0;
const endpoint = `https://management.azure.com/subscriptions/${subscriptionId}/providers/Microsoft.CognitiveServices/locations/${region}/usages?api-version=2025-06-01`;
const scope = { subscriptionId, region, meters: [meter] };
const opts = { azureQuotaSubscription: subscriptionId, azureQuotaRegion: region, azureQuotaMeters: meter };
const row = (name: string, currentValue = 0) => ({
  name: { value: name, localizedValue: "private label" },
  currentValue, limit: 500, unit: "Count", id: "private ARM id",
});
const token = async () => "test-management-token";

describe("Azure allocation", () => {
  test("each effective scope edit changes identity, but an equivalent set keeps its cached identity", () => {
    const configured = { ...scope, subscriptionId: "aaaaaaaa-0000-4000-8000-000000000000", meters: [meter, another] };
    const fingerprint = allocationScopeFingerprint(configured);
    expect(allocationScopeFingerprint({
      ...configured, subscriptionId: configured.subscriptionId.toUpperCase(), meters: [another, meter],
    })).toBe(fingerprint);
    for (const changed of [
      { ...configured, subscriptionId },
      { ...configured, region: "westus" },
      { ...configured, meters: [meter] },
    ]) expect(allocationScopeFingerprint(changed)).not.toBe(fingerprint);
  });
  test("requires an explicit subscription, region and bounded meter list", () => {
    expect(allocationScope({})).toBeUndefined();
    expect(allocationScope(opts)).toEqual(scope);
    for (const invalid of [
      { ...opts, azureQuotaSubscription: "argument --injection" },
      { ...opts, azureQuotaRegion: "eastus2/../" },
      { ...opts, azureQuotaMeters: "wrong" },
      { ...opts, azureQuotaMeters: "" },
      { ...opts, azureQuotaMeters: `${meter},${meter}` },
    ]) {
      expect(() => allocationScope(invalid)).toThrow("Azure allocation");
    }
  });

  test("reads validated continuations and publishes only selected allocation values", async () => {
    const calls: [string, HttpOptions][] = [];
    const deadlineAt = 2000;
    const nextLink = `${endpoint}&%24skiptoken=second`;
    const output = await fetchAzureAllocation({ ...scope, meters: [meter, another] }, {
      now, dataDir: "", deadlineAt,
      requestJson: async (url, options) => {
        calls.push([url, options]);
        return {
          status: 200, body: calls.length === 1
            ? { value: [row(meter), row("OpenAI.ProvisionedManaged", 15)], nextLink }
            : { value: [row(another, 43)] },
        };
      },
    }, token);
    expect(calls.map(([url]) => url)).toEqual([endpoint, nextLink]);
    expect(calls.every(([, options]) => options.deadlineAt === deadlineAt &&
      options.headers?.Authorization === "Bearer test-management-token")).toBe(true);
    expect(output.caps).toEqual([
      { id: meter, label: meter, used: 0, limit: 500, unit: "quota units" },
      { id: another, label: another, used: 43, limit: 500, unit: "quota units" },
    ]);
    expect(output.windows).toEqual([]);
    expect(JSON.stringify(output)).not.toContain("private");
  });

  test.each([
    "https://evil.example/?api-version=2025-06-01",
    `${endpoint.replace("/eastus2/", "/westus/")}&skip=1`,
    endpoint,
  ])("rejects foreign, cross-scope and repeated continuations", async (nextLink) => {
    let count = 0;
    await expect(fetchAzureAllocation(scope, {
      now, dataDir: "",
      requestJson: async () => {
        count++;
        return { status: 200, body: { value: [], nextLink } };
      },
    }, token)).rejects.toMatchObject({ code: "bad_response" });
    expect(count).toBe(1);
  });

  test.each([
    [401, "auth", "az login"],
    [403, "auth", "Cognitive Services Usages Reader"],
    [404, "provider_error", "subscription and region"],
    [429, "rate_limited", "Rate limited"],
    [500, "provider_error", "HTTP 500"],
  ] as const)("maps ARM %s to sanitized guidance", async (status, code, message) => {
    await expect(fetchAzureAllocation(scope, {
      now, dataDir: "",
      requestJson: async () => {
        const retryAt = status === 429 ? "2026-12-30T00:01:00.000Z" : undefined;
        throw new HttpError(code, status === 429 ? "Rate limited." : `The provider returned HTTP ${status}.`, status, retryAt);
      },
    }, token)).rejects.toMatchObject({ code, message: expect.stringContaining(message) });
  });

  test("rejects missing or malformed selected data instead of filling in amounts", async () => {
    for (const value of [[], [row(meter, -1)], [row(meter), row(meter)], [{ ...row(meter), limit: 0 }]]) {
      await expect(fetchAzureAllocation(scope, {
        now, dataDir: "",
        requestJson: async () => ({ status: 200, body: { value } }),
      }, token)).rejects.toMatchObject({ code: "bad_response" });
    }
  });

  test("requests only the selected public-cloud ARM token and sanitizes CLI failures", async () => {
    const context = { now, dataDir: "", requestJson: async () => ({ status: 0, body: null }) };
    const access = await getAzureArmToken(scope, context, async (program, args) => {
      expect(program).toBe("az");
      expect(args).toContain(subscriptionId);
      expect(args).toContain("https://management.azure.com/");
      expect(args).toContain("accessToken");
      return "token.text.123\n";
    }, "linux");
    expect(access).toBe("token.text.123");

    for (const [input, code, message] of [
      [{ code: "ENOENT" }, "auth", "Install Azure CLI"],
      [{ stderr: "Please run 'az login' with private-subscription-id" }, "auth", "az login"],
      [{ stderr: "Subscription private-subscription-id doesn't exist" }, "auth", "subscription"],
      [{ stderr: "unexpected private-subscription-id" }, "provider_error", "could not"],
      [{ killed: true }, "timeout", "timed out"],
    ] as const) {
      try {
        await getAzureArmToken(scope, context, async () => { throw input; });
        throw new Error("expected error");
      } catch (error) {
        expect(error).toBeInstanceOf(HttpError);
        const failure = error as HttpError;
        expect(failure.code).toBe(code);
        expect(failure.message).toContain(message);
        expect(failure.message).not.toContain("private-subscription");
      }
    }
  });
});
