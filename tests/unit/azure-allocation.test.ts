import { describe, expect, test } from "bun:test";
import { HttpError } from "../../src/core/http-error.ts";
import type { HttpOptions } from "../../src/core/http-error.ts";
import {
  allocationScope, allocationScopeFingerprint, effectiveAllocationFields, fetchAzureAllocation,
  getAzureArmToken, resolveAllocationScope,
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
    expect(allocationScope({}, {})).toBeUndefined();
    expect(allocationScope(opts, {})).toEqual(scope);
    for (const invalid of [
      { ...opts, azureQuotaSubscription: "argument --injection" },
      { ...opts, azureQuotaRegion: "eastus2/../" },
      { ...opts, azureQuotaMeters: "wrong" },
      { ...opts, azureQuotaMeters: "" },
      { ...opts, azureQuotaMeters: `${meter},${meter}` },
    ]) {
      expect(() => allocationScope(invalid, {})).toThrow("Azure allocation");
    }
  });

  test("resolves trimmed env values per field with explicit options taking precedence", async () => {
    const injected = "11111111-1111-4111-8111-111111111111";
    const env = {
      AZURE_QUOTA_SUBSCRIPTION: `  ${injected} \t`,
      AZURE_QUOTA_REGION: " westus ",
      AZURE_QUOTA_METERS: ` ${meter} , ${another} `,
    };
    expect(effectiveAllocationFields({}, env)).toEqual({
      subscriptionId: injected,
      region: "westus",
      rawMeters: `${meter} , ${another}`,
    });
    expect(allocationScope({}, env)).toEqual({
      subscriptionId: injected, region: "westus", meters: [meter, another],
    });
    expect(allocationScope({
      azureQuotaSubscription: ` ${subscriptionId} `,
      azureQuotaRegion: "   ",
      azureQuotaMeters: another,
    }, env)).toEqual({
      subscriptionId, region: "westus", meters: [another],
    });
    expect(allocationScope({ azureQuotaRegion: "southcentralus" }, env)).toEqual({
      subscriptionId: injected, region: "southcentralus", meters: [meter, another],
    });
    expect(allocationScope({ azureQuotaMeters: another }, env)).toEqual({
      subscriptionId: injected, region: "westus", meters: [another],
    });
    expect(allocationScope({ azureQuotaSubscription: "", azureQuotaRegion: " ", azureQuotaMeters: "\t" }, env)).toEqual({
      subscriptionId: injected, region: "westus", meters: [meter, another],
    });
    expect(allocationScope({ azureQuotaSubscription: "", azureQuotaRegion: "", azureQuotaMeters: "" }, {})).toBeUndefined();
    const empty = {
      AZURE_QUOTA_SUBSCRIPTION: " ", AZURE_QUOTA_REGION: " ", AZURE_QUOTA_METERS: "\t",
    };
    expect(allocationScope({ azureQuotaSubscription: " ", azureQuotaRegion: "", azureQuotaMeters: "" }, empty)).toBeUndefined();
    let runCalls = 0;
    const run = async (): Promise<string> => { runCalls++; return injected; };
    expect(await resolveAllocationScope({}, { env: empty, run })).toEqual({ kind: "disabled" });
    expect(runCalls).toBe(0);
  });

  test("uses the process environment when no explicit environment is supplied", async () => {
    const keys = ["AZURE_QUOTA_SUBSCRIPTION", "AZURE_QUOTA_REGION", "AZURE_QUOTA_METERS"] as const;
    const saved = keys.map((key) => process.env[key]);
    try {
      process.env.AZURE_QUOTA_SUBSCRIPTION = ` ${subscriptionId} `;
      process.env.AZURE_QUOTA_REGION = ` ${region} `;
      process.env.AZURE_QUOTA_METERS = ` ${meter} `;
      expect(allocationScope({})).toEqual(scope);
      expect(await resolveAllocationScope({}, {
        run: async () => { throw new Error("CLI must not run"); },
        now,
      })).toEqual({ kind: "ready", scope });
    } finally {
      keys.forEach((key, index) => {
        if (saved[index] === undefined) delete process.env[key];
        else process.env[key] = saved[index];
      });
    }
  });

  test("env opt-in with region and meters resolves the default subscription without exposing it", async () => {
    const calls: Array<{ command: string; args: string[]; timeout: number }> = [];
    const env = { AZURE_QUOTA_REGION: ` ${region} `, AZURE_QUOTA_METERS: ` ${meter} ` };
    const result = await resolveAllocationScope({}, {
      env,
      now,
      run: async (command, args, options) => {
        calls.push({ command, args, timeout: options.timeout });
        return ` ${subscriptionId}\r\n`;
      },
    });
    expect(result).toEqual({ kind: "ready", scope });
    expect(calls).toEqual([{
      command: "az",
      args: ["account", "show", "--query", "id", "--output", "tsv", "--only-show-errors"],
      timeout: 8_000,
    }]);
    expect(JSON.stringify(result)).toContain(subscriptionId);

    let explicitCalls = 0;
    const explicit = await resolveAllocationScope({
      azureQuotaSubscription: "11111111-1111-4111-8111-111111111111",
    }, {
      env,
      now,
      run: async () => { explicitCalls++; return subscriptionId; },
    });
    expect(explicitCalls).toBe(0);
    expect(explicit).toEqual({
      kind: "ready", scope: { ...scope, subscriptionId: "11111111-1111-4111-8111-111111111111" },
    });
  });

  test("incomplete or invalid region/meters never invoke the default subscription CLI", async () => {
    let calls = 0;
    const run = async (): Promise<string> => { calls++; return subscriptionId; };
    for (const env of [
      { AZURE_QUOTA_SUBSCRIPTION: subscriptionId },
      { AZURE_QUOTA_REGION: region },
      { AZURE_QUOTA_METERS: meter },
      { AZURE_QUOTA_REGION: "bad/region", AZURE_QUOTA_METERS: meter },
      { AZURE_QUOTA_REGION: region, AZURE_QUOTA_METERS: "wrong" },
    ]) {
      const result = await resolveAllocationScope({}, { env, run, now });
      expect(result.kind).toBe("invalid");
      if (result.kind === "invalid") {
        expect(result.error.code).toBe("bad_response");
        expect(result.error.message).toContain("Azure allocation needs");
      }
      expect(calls).toBe(0);
    }
    const invalidExplicit = await resolveAllocationScope({
      azureQuotaSubscription: "not-a-uuid", azureQuotaRegion: region, azureQuotaMeters: meter,
    }, { env: {}, run, now });
    expect(invalidExplicit.kind).toBe("invalid");
    expect(calls).toBe(0);
  });

  test("maps default-subscription CLI failures to sanitized actionable errors", async () => {
    const env = { AZURE_QUOTA_REGION: region, AZURE_QUOTA_METERS: meter };
    for (const [input, code, message] of [
      [{ code: "ENOENT" }, "auth", "Install Azure CLI"],
      [{ stderr: "Please run 'az login' with private-account-id" }, "auth", "az login"],
      [{ stderr: "No subscription was found for private-account-id" }, "auth", "az login"],
      [{ stderr: "unexpected private-account-id" }, "provider_error", "default subscription"],
      [{ killed: true }, "timeout", "timed out"],
    ] as const) {
      const result = await resolveAllocationScope({}, {
        env, now, run: async () => { throw input; },
      });
      expect(result.kind).toBe("invalid");
      if (result.kind === "invalid") {
        expect(result.error.code).toBe(code);
        expect(result.error.message).toContain(message);
        expect(result.error.message).not.toContain("private-account-id");
      }
    }
    const malformed = await resolveAllocationScope({}, {
      env, now, run: async () => "private-malformed-id\n",
    });
    expect(malformed.kind).toBe("invalid");
    if (malformed.kind === "invalid") {
      expect(malformed.error.code).toBe("auth");
      expect(malformed.error.message).toContain("default subscription");
      expect(malformed.error.message).not.toContain("private-malformed-id");
    }
    let called = false;
    const expired = await resolveAllocationScope({}, {
      env, now: () => 100, deadlineAt: 100,
      run: async () => { called = true; return subscriptionId; },
    });
    expect(expired.kind).toBe("invalid");
    if (expired.kind === "invalid") expect(expired.error.code).toBe("timeout");
    expect(called).toBe(false);
    const controller = new AbortController();
    controller.abort();
    const aborted = await resolveAllocationScope({}, {
      env, now, signal: controller.signal,
      run: async () => { called = true; return subscriptionId; },
    });
    expect(aborted.kind).toBe("invalid");
    if (aborted.kind === "invalid") expect(aborted.error.code).toBe("timeout");
    expect(called).toBe(false);
  });

  test("uses the Windows cmd launch pattern for the default subscription query", async () => {
    const calls: Array<{ command: string; args: string[] }> = [];
    const result = await resolveAllocationScope({}, {
      env: { AZURE_QUOTA_REGION: region, AZURE_QUOTA_METERS: meter },
      platform: "win32",
      now,
      run: async (command, args) => {
        calls.push({ command, args });
        return `${subscriptionId}\r\n`;
      },
    });
    expect(result).toEqual({ kind: "ready", scope });
    expect(calls).toEqual([{
      command: "cmd.exe",
      args: ["/d", "/s", "/c", "az", "account", "show", "--query", "id", "--output", "tsv", "--only-show-errors"],
    }]);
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
