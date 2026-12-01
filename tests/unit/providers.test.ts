import { describe, expect, test } from "bun:test";
import type { AdapterContext } from "../../src/providers/types.ts";
import { DEFAULT_SELECTION, type AdapterConnection, type ProviderKind } from "../../src/core/types.ts";
import { tavilyAdapter } from "../../src/providers/tavily.ts";
import { openRouterAdapter } from "../../src/providers/openrouter.ts";
import { openCodeGoAdapter } from "../../src/providers/opencode-go.ts";
import { codexAdapter } from "../../src/providers/codex.ts";
import { openCodeZenAdapter } from "../../src/providers/opencode-zen.ts";
import { exaAdapter } from "../../src/providers/exa.ts";
import { HttpError } from "../../src/core/http-error.ts";
import { renderWindow } from "../../src/section/view/window.ts";
import { NOW, RESET } from "../fixtures/provider.ts";

const context = (body: (url: string) => unknown): AdapterContext => ({
  now: () => NOW,
  requestJson: async (url) => ({ status: 200, body: body(url) }),
  dataDir: "",
});

const connection = (
  kind: ProviderKind,
  secret: Record<string, string> = {},
  extra: Partial<AdapterConnection> = {},
): AdapterConnection => ({
  id: kind,
  kind,
  label: kind,
  createdAt: new Date(NOW).toISOString(),
  secret,
  ...extra,
});

describe("provider adapters", () => {
  test("tavily maps plan, key, and PAYG limits to monthly windows", async () => {
    const result = await tavilyAdapter.fetch(
      connection("tavily", { apiKey: "tvly" }),
      context(() => ({
        key: { usage: 10, limit: 100 },
        account: { plan_usage: 200, plan_limit: 1000, paygo_usage: 5, paygo_limit: 20 },
      })),
    );
    expect(result.windows).toHaveLength(3);
    expect(result.windows.map((window) => window.label)).toEqual(["Credits", "Key", "PAYG"]);
    expect(result.windows[0].remainingPercent).toBe(80);
    expect(result.windows[0].resetAt).toBe("2026-12-01T00:00:00.000Z");
    expect(result.windows[0].durationSeconds).toBe(30 * 86_400);
    expect(result.windows[0].used?.value).toBe(200);
    expect(result.windows[0].limit?.value).toBe(1000);
    expect(result.windows[1].used?.value).toBe(10);
    expect(result.windows[1].limit?.value).toBe(100);
    expect(result.windows[2].used?.value).toBe(5);
    expect(result.windows[2].limit?.value).toBe(20);
    expect(result.caps).toHaveLength(0);
  });

  test("tavily keeps PAYG usage without a maximum as a balance and hides key usage", async () => {
    const result = await tavilyAdapter.fetch(
      connection("tavily", { apiKey: "tvly" }),
      context(() => ({
        key: { usage: 10 },
        account: { plan_usage: 200, plan_limit: 1000, paygo_usage: 5 },
      })),
    );
    expect(result.windows).toHaveLength(1);
    expect(result.caps).toHaveLength(0);
    expect(result.balances.find((balance) => balance.id === "key-used")).toBeUndefined();
    expect(result.balances.find((balance) => balance.id === "paygo-used")?.value).toBe(5);
  });

  test("openrouter maps a limited key to a window and an unlimited key to spend", async () => {
    const limited = await openRouterAdapter.fetch(
      connection("openrouter", { apiKey: "sk-or" }),
      context(() => ({ data: { limit: 100, limit_remaining: 40, limit_reset: "monthly" } })),
    );
    expect(limited.windows[0].remainingPercent).toBe(40);
    expect(limited.windows[0].durationSeconds).toBeGreaterThan(0);

    const unlimited = await openRouterAdapter.fetch(
      connection("openrouter", { apiKey: "sk-or" }),
      context(() => ({ data: { limit: null, limit_remaining: null, usage_monthly: 12.5 } })),
    );
    expect(unlimited.windows).toHaveLength(0);
    expect(unlimited.balances[0].value).toBe(12.5);

    const missing = await openRouterAdapter.fetch(
      connection("openrouter", { apiKey: "sk-or" }),
      context(() => ({ data: { limit: 100, limit_remaining: null, limit_reset: "monthly" } })),
    );
    expect(missing.windows[0].error?.message).toBe("Remaining limit unavailable.");
  });

  test("opencode go maps rolling and weekly windows", async () => {
    const result = await openCodeGoAdapter.fetch(
      connection("opencode-go", { apiKey: "oc" }),
      context(() => ({
        usage: {
          rolling: { percent: 10, resetsAt: RESET },
          weekly: { percent: 20, resetsAt: RESET },
        },
      })),
    );
    expect(result.windows).toHaveLength(2);
    expect(result.windows[0].remainingPercent).toBe(90);
    expect(result.windows[1].remainingPercent).toBe(80);
  });

  test("opencode go uses precise Console meters to match the built-in Usage percentages", async () => {
    const requested: string[] = [];
    const result = await openCodeGoAdapter.fetch(
      connection("opencode-go", { apiKey: "oc" }),
      context((url) => {
        requested.push(url);
        if (!url.endsWith("/console/api/go/status")) {
          return { usage: { rolling: { percent: 4, resetsAt: RESET } } };
        }
        return {
          product: "go",
          access: {
            meters: {
              fiveHour: { usedMicroCents: 48, limitMicroCents: 1000, resetsAt: RESET },
              week: { usedMicroCents: 110, limitMicroCents: 1000, resetsAt: RESET },
              month: { usedMicroCents: 130, limitMicroCents: 1000, resetsAt: RESET },
            },
          },
        };
      }),
    );
    expect(requested).toEqual(["https://opencode.ai/console/api/go/status"]);
    expect(result.windows.map(({ id, remainingPercent }) => [id, remainingPercent])).toEqual([
      ["rolling", 95.2],
      ["weekly", 89],
      ["monthly", 87],
    ]);
    const html = renderWindow(result.windows[0], DEFAULT_SELECTION, NOW);
    expect(html).toContain('class="quota-value">95%</span>');
    expect(html).toContain("5h 95% remaining");
    expect(html).toContain("width:95.20%");
  });

  test("opencode go fills a missing 5h reset from usage without replacing precise Console meters", async () => {
    const requested: string[] = [];
    const rollingReset = new Date(NOW + 5 * 3600_000).toISOString();
    const result = await openCodeGoAdapter.fetch(
      connection("opencode-go", { apiKey: "oc" }),
      context((url) => {
        requested.push(url);
        if (url.endsWith("/console/api/go/status")) {
          return {
            product: "go",
            access: {
              meters: {
                fiveHour: { usedMicroCents: 0, limitMicroCents: 1000, resetsAt: null },
                week: { usedMicroCents: 123, limitMicroCents: 1000, resetsAt: RESET },
                month: { usedMicroCents: 134, limitMicroCents: 1000, resetsAt: RESET },
              },
            },
          };
        }
        return {
          usage: {
            rolling: { status: "ok", percent: 0, resetsAt: rollingReset },
            weekly: { status: "ok", percent: 12, resetsAt: RESET },
            monthly: { status: "ok", percent: 13, resetsAt: RESET },
          },
        };
      }),
    );
    expect(requested).toEqual([
      "https://opencode.ai/console/api/go/status",
      "https://opencode.ai/zen/go/v1/usage",
    ]);
    expect(result.windows[0]).toEqual({
      id: "rolling",
      label: "5h",
      remainingPercent: 100,
      resetAt: rollingReset,
      durationSeconds: 18_000,
    });
    expect(result.windows.slice(1).map(({ id, remainingPercent }) => [id, remainingPercent])).toEqual([
      ["weekly", 87.7],
      ["monthly", 86.6],
    ]);
  });

  test("opencode go does not call the usage fallback during a Console Retry-After", async () => {
    const requested: string[] = [];
    const retryAt = new Date(NOW + 300_000).toISOString();
    const result = openCodeGoAdapter.fetch(
      connection("opencode-go", { apiKey: "oc" }),
      {
        now: () => NOW,
        dataDir: "",
        requestJson: async (url) => {
          requested.push(url);
          throw new HttpError("rate_limited", "The provider is temporarily unavailable.", 503, retryAt);
        },
      },
    );
    await expect(result).rejects.toMatchObject({ code: "rate_limited", retryAt });
    expect(requested).toEqual(["https://opencode.ai/console/api/go/status"]);
  });

  test("opencode go keeps valid Console meters when the fallback is unavailable", async () => {
    const requested: string[] = [];
    const result = await openCodeGoAdapter.fetch(
      connection("opencode-go", { apiKey: "oc" }),
      context((url) => {
        requested.push(url);
        if (!url.endsWith("/console/api/go/status")) {
          throw new HttpError("timeout", "The provider did not answer in time.");
        }
        return {
          product: "go",
          access: { meters: { week: { usedMicroCents: 100, limitMicroCents: 1000, resetsAt: RESET } } },
        };
      }),
    );
    expect(requested).toHaveLength(2);
    expect(result.windows.map(({ id, remainingPercent }) => [id, remainingPercent])).toEqual([
      ["weekly", 90],
    ]);
  });

  test("opencode go hides a shared OpenCode sign-in without a Go entitlement", async () => {
    const fetchGo = openCodeGoAdapter.fetch(connection("opencode-go", { accessToken: "shared" }), {
      ...context(() => ({})),
      requestJson: async () => {
        throw new HttpError("auth", "The provider rejected the credential.", 403);
      },
    });
    await expect(fetchGo).rejects.toMatchObject({
      code: "not_configured",
      message: "OpenCode Go is not active for this OpenCode account.",
    });
  });

  test("opencode go hides a Console account without a Go product", async () => {
    const requested: string[] = [];
    const result = openCodeGoAdapter.fetch(connection("opencode-go", { accessToken: "shared" }), {
      ...context(() => ({})),
      requestJson: async (url) => {
        requested.push(url);
        if (url.endsWith("/console/api/go/status")) {
          return { status: 200, body: { product: "zen", access: { meters: {} } } };
        }
        throw new HttpError("auth", "The provider rejected the credential.", 403);
      },
    });
    await expect(result).rejects.toMatchObject({ code: "not_configured" });
    expect(requested).toEqual([
      "https://opencode.ai/console/api/go/status",
      "https://opencode.ai/zen/go/v1/usage",
    ]);
  });

  test("opencode go reports a bad response for an active Go plan without meters", async () => {
    const result = openCodeGoAdapter.fetch(connection("opencode-go", { accessToken: "shared" }), {
      ...context(() => ({})),
      requestJson: async (url) => ({
        status: 200,
        body: url.endsWith("/console/api/go/status")
          ? { product: "go", access: { meters: {} } }
          : { usage: {} },
      }),
    });
    await expect(result).rejects.toMatchObject({ code: "bad_response" });
  });

  test("opencode go keeps network failures when Console and the fallback both fail", async () => {
    const result = openCodeGoAdapter.fetch(connection("opencode-go", { accessToken: "shared" }), {
      ...context(() => ({})),
      requestJson: async () => {
        throw new HttpError("network", "Could not reach the provider.");
      },
    });
    await expect(result).rejects.toMatchObject({ code: "network" });
  });

  test("opencode go falls back to API-key usage when Console refuses the key", async () => {
    const requested: string[] = [];
    const result = await openCodeGoAdapter.fetch(connection("opencode-go", { apiKey: "oc" }), {
      ...context(() => ({})),
      requestJson: async (url, options) => {
        requested.push(url);
        expect(options?.headers?.Authorization).toBe("Bearer oc");
        if (url.endsWith("/console/api/go/status")) throw new HttpError("auth", "Forbidden", 403);
        return { status: 200, body: { usage: { rolling: { percent: 4, resetsAt: RESET } } } };
      },
    });
    expect(requested).toEqual([
      "https://opencode.ai/console/api/go/status",
      "https://opencode.ai/zen/go/v1/usage",
    ]);
    expect(result.windows[0].remainingPercent).toBe(96);
  });

  test("opencode go honors Console rate limits instead of making a second request", async () => {
    const failure = new HttpError("rate_limited", "Rate limited", 429, RESET);
    const requested: string[] = [];
    await expect(openCodeGoAdapter.fetch(connection("opencode-go", { apiKey: "oc" }), {
      ...context(() => ({})),
      requestJson: async (url) => {
        requested.push(url);
        throw failure;
      },
    })).rejects.toBe(failure);
    expect(requested).toEqual(["https://opencode.ai/console/api/go/status"]);
  });

  test("opencode go keeps a malformed reported window as a window error", async () => {
    const result = await openCodeGoAdapter.fetch(
      connection("opencode-go", { apiKey: "oc" }),
      context(() => ({
        usage: {
          rolling: { percent: 10, resetsAt: null },
          weekly: { percent: 20, resetsAt: RESET },
        },
      })),
    );
    expect(result.windows.find((window) => window.id === "rolling")?.error?.message).toBe(
      "Reset time unavailable.",
    );
    expect(result.windows.find((window) => window.id === "weekly")?.remainingPercent).toBe(80);
  });

  test("codex keeps a malformed reported window as a window error", async () => {
    const result = await codexAdapter.fetch(
      connection("codex", { accessToken: "token", accountId: "acct" }),
      context(() => ({
        rate_limit: {
          primary_window: { used_percent: 20, limit_window_seconds: 18_000, reset_at: null },
          secondary_window: { used_percent: 30, limit_window_seconds: 604_800, reset_at: RESET },
        },
      })),
    );
    expect(result.windows.find((window) => window.label === "5h")?.error?.message).toBe(
      "Reset time unavailable.",
    );
    expect(result.windows.find((window) => window.label === "7d")?.remainingPercent).toBe(70);
  });

  test("codex maps supplied ChatGPT windows and credits", async () => {
    const result = await codexAdapter.fetch(
      connection("codex", { accessToken: "token", accountId: "acct" }),
      context(() => ({
        rate_limit: {
          primary_window: { used_percent: 20, limit_window_seconds: 18_000, reset_at: RESET },
          secondary_window: { used_percent: 30, limit_window_seconds: 604_800, reset_at: RESET },
        },
        credits: { has_credits: true, balance: 3 },
      })),
    );
    expect(result.windows).toHaveLength(2);
    expect(result.windows[0].remainingPercent).toBe(80);
    expect(result.balances[0].value).toBe(3);
  });

  test("codex uses reset_after_seconds and ignores credits the account does not have", async () => {
    const result = await codexAdapter.fetch(
      connection("codex", { accessToken: "token", accountId: "acct" }),
      context(() => ({
        rate_limit: {
          primary_window: {
            used_percent: 10,
            limit_window_seconds: 18_000,
            reset_after_seconds: 3600,
          },
        },
        credits: { has_credits: false, balance: 0 },
      })),
    );
    expect(result.windows[0].resetAt).toBe(new Date(NOW + 3_600_000).toISOString());
    expect(result.balances).toEqual([]);
  });

  test("codex adds a monthly spend window when no rate-limit month exists", async () => {
    const result = await codexAdapter.fetch(
      connection("codex", { accessToken: "token", accountId: "acct" }),
      context(() => ({
        rate_limit: {
          primary_window: { used_percent: 10, limit_window_seconds: 18_000, reset_at: RESET },
        },
        spend_control: { individual_limit: { remaining_percent: 40, reset_at: RESET } },
      })),
    );
    expect(result.windows.find((window) => window.id === "spend-monthly")?.remainingPercent).toBe(40);
  });

  test("codex surfaces a rejected sign-in without leaking the token", async () => {
    await expect(
      codexAdapter.fetch(
        connection("codex", { accessToken: "sentinel-token", accountId: "acct" }),
        {
          ...context(() => ({})),
          requestJson: async () => {
            throw new HttpError("auth", "rejected");
          },
        },
      ),
    ).rejects.toThrow("Sign in again in OpenCode");
  });

  test("codex requires an OpenCode token and account id, never the CLI file", async () => {
    await expect(
      codexAdapter.fetch(connection("codex", { apiKey: "sk-only" }), context(() => ({}))),
    ).rejects.toThrow("API keys cannot read ChatGPT quota");
    await expect(
      codexAdapter.fetch(connection("codex", { accessToken: "token" }), context(() => ({}))),
    ).rejects.toThrow("needs an account id");
  });

  test("codex sends the account id in ChatGPT-Account-Id", async () => {
    let header: string | undefined;
    await codexAdapter.fetch(connection("codex", { accessToken: "token", accountId: "acct" }), {
      ...context(() => ({})),
      requestJson: async (_url, options) => {
        header = options.headers?.["ChatGPT-Account-Id"];
        return {
          status: 200,
          body: {
            rate_limit: {
              primary_window: { used_percent: 10, limit_window_seconds: 18_000, reset_at: RESET },
            },
          },
        };
      },
    });
    expect(header).toBe("acct");
  });

  test("openrouter, Go and Zen accept an OAuth access token", async () => {
    const authHeader = (options: { headers?: Record<string, string> } | undefined) =>
      options?.headers?.Authorization;
    const headers: string[] = [];
    const capture = async (url: string, options?: { headers?: Record<string, string> }) => {
      headers.push(`${url} ${authHeader(options)}`);
      if (url.includes("openrouter")) return { status: 200, body: { data: { usage_monthly: 1 } } };
      if (url.includes("/console/api/go/status")) return { status: 200, body: {} };
      if (url.includes("/zen/go/v1/usage")) {
        return { status: 200, body: { usage: { rolling: { percent: 1, resetsAt: RESET } } } };
      }
      if (url.includes("/usage/models")) return { status: 200, body: { requests: 1 } };
      return { status: 200, body: [] };
    };
    await openRouterAdapter.fetch(connection("openrouter", { accessToken: "oat" }), {
      ...context(() => ({})),
      requestJson: capture,
    });
    await openCodeGoAdapter.fetch(connection("opencode-go", { accessToken: "oat" }), {
      ...context(() => ({})),
      requestJson: capture,
    });
    await openCodeZenAdapter.fetch(connection("opencode-zen", { accessToken: "oat" }), {
      ...context(() => ({})),
      requestJson: capture,
    });
    expect(headers.every((line) => line.endsWith("Bearer oat"))).toBe(true);
  });

  test("zen reads x-org-id from secret.accountId", async () => {
    let org: string | undefined;
    await openCodeZenAdapter.fetch(
      connection("opencode-zen", { apiKey: "key", accountId: "org-1" }),
      {
        ...context(() => ({})),
        requestJson: async (_url, options) => {
          org = options.headers?.["x-org-id"];
          return { status: 200, body: { requests: 1 } };
        },
      },
    );
    expect(org).toBe("org-1");
  });

  test("exa maps the team credit balance and expiring credits", async () => {
    const result = await exaAdapter.fetch(connection("exa", { apiKey: "exa-key" }), {
      ...context(() => ({})),
      requestJson: async (_url, options) => {
        expect(options.headers?.["x-api-key"]).toBe("exa-key");
        return {
          status: 200,
          body: {
            credits_usd: 42.5,
            expiring_credits: [{ amount_usd: 10, expires_at: RESET }],
          },
        };
      },
    });
    expect(result.windows).toHaveLength(0);
    expect(result.caps).toHaveLength(0);
    expect(result.balances[0]).toEqual({
      id: "credits",
      label: "Credits",
      value: 42.5,
      unit: "USD",
    });
    expect(result.balances[1]?.value).toBe(10);
  });

  test("exa reports a normal search key as a credential error", async () => {
    await expect(
      exaAdapter.fetch(connection("exa", { apiKey: "search-key" }), {
        ...context(() => ({})),
        requestJson: async () => {
          throw new HttpError("auth", "rejected", 401);
        },
      }),
    ).rejects.toThrow("Team Management service key");
  });

  test("zen surfaces an auth failure", async () => {
    await expect(
      openCodeZenAdapter.fetch(
        connection("opencode-zen", { apiKey: "key" }),
        {
          ...context(() => ({})),
          requestJson: async () => {
            throw new HttpError("auth", "rejected");
          },
        },
      ),
    ).rejects.toThrow("rejected");
  });

  test("Zen omits an unreported request count and avoids account IDs in labels", async () => {
    const result = await openCodeZenAdapter.fetch(connection("opencode-zen", { apiKey: "key" }), {
      now: () => NOW,
      dataDir: "",
      requestJson: async (url) => ({
        status: 200,
        body: url.includes("/budgets/")
          ? [{ serviceAccountId: "internal-account-id", spentMicroCents: 0, limitMicroCents: 100 }]
          : { items: [{}] },
      }),
    });
    expect(result.balances).toEqual([]);
    expect(result.caps[0].label).toBe("Budget 1");
  });

  test("Zen forwards the budget rate limit even after usage succeeds", async () => {
    const limited = new HttpError("rate_limited", "Rate limited.", 429, RESET);
    await expect(openCodeZenAdapter.fetch(connection("opencode-zen", { apiKey: "key" }), {
      now: () => NOW,
      dataDir: "",
      requestJson: async (url) => {
        if (url.includes("/budgets/")) throw limited;
        return { status: 200, body: { requests: 0 } };
      },
    })).rejects.toBe(limited);
  });

  test("zen reads the current per-model usage shape and ignores the retired budget endpoint", async () => {
    const result = await openCodeZenAdapter.fetch(connection("opencode-zen", { apiKey: "key" }), {
      now: () => NOW,
      dataDir: "",
      requestJson: async (url) => {
        if (url.includes("/usage/models")) {
          return { status: 200, body: { items: [{ totalRequests: 2 }, { totalRequests: 5 }] } };
        }
        throw new HttpError("provider_error", "The provider returned HTTP 404.", 404);
      },
    });
    expect(result.balances).toEqual([
      { id: "requests", label: "Requests (30d)", value: 7, unit: "requests" },
    ]);
    expect(result.caps).toEqual([]);
  });

  test("zen maps requests and budget caps", async () => {
    const result = await openCodeZenAdapter.fetch(
      connection("opencode-zen", { apiKey: "key" }),
      context((url) => {
        if (url.includes("/usage/models")) return { requests: 12 };
        return [
          {
            serviceAccountId: "svc",
            name: "Main",
            spentMicroCents: 1_000_000_000,
            limitMicroCents: 5_000_000_000,
          },
        ];
      }),
    );
    expect(result.balances[0].value).toBe(12);
    expect(result.caps[0].used).toBe(10);
    expect(result.caps[0].limit).toBe(50);
  });
});
