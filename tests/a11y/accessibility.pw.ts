import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { AZURE_COST_STALE_AFTER_MS } from "../../src/core/bridge.ts";
import { formatReset, formatResetShort } from "../../src/core/normalize.ts";
import { isStaleSample, staleMessageFor } from "../../src/core/snapshot-merge.ts";
import { DEFAULT_SELECTION, type ProviderSnapshot } from "../../src/core/types.ts";
import { renderProviderSection } from "../../src/section/view/provider-section.ts";
import { renderSelector } from "../../src/section/view/selector.ts";
import { renderProvider } from "../../src/section/view/window.ts";
import { bindProviderInfoDisclosures } from "../../src/section/info-disclosure.ts";
import { NOW, RESET } from "../fixtures/provider.ts";

const sectionCss = readFileSync(new URL("../../src/section/style.css", import.meta.url), "utf8");
const settingsCss = readFileSync(new URL("../../src/settings/style.css", import.meta.url), "utf8");
const AZURE_NOW = Date.UTC(2026, 11, 30, 9);
const AZURE_NOTE = "Azure cost data can lag by 12–24 hours. Recent spending may be missing.";

const azureProvider = () => ({
  connectionId: "bridge-azure-cost",
  kind: "azure-cost" as const,
  label: "Azure Foundry",
  state: "ok" as const,
  windows: [{
    id: "monthly-budget",
    label: "Monthly",
    remainingPercent: 100 * (1 - 526.057684 / 800),
    resetAt: "2027-01-01T00:00:00.000Z",
    durationSeconds: 31 * 86_400,
    used: { value: 526.057684, unit: "USD" },
    limit: { value: 800, unit: "USD" },
  }],
  caps: [],
  balances: [],
  note: AZURE_NOTE,
  fetchedAt: new Date(AZURE_NOW).toISOString(),
  refreshing: false,
});

const otherProvider = () => ({
  connectionId: "bridge-openrouter",
  kind: "openrouter" as const,
  label: "OpenRouter",
  state: "ok" as const,
  windows: [{
    id: "primary",
    label: "Primary",
    remainingPercent: 50,
    resetAt: "2027-01-01T00:00:00.000Z",
    durationSeconds: 86_400,
  }],
  caps: [],
  balances: [],
  note: "Other provider note.",
  fetchedAt: new Date(AZURE_NOW).toISOString(),
  refreshing: false,
});

const panelPage = (content: string, withBodyRefresh = false): string =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>
    :root {
      --oc-bg:#faf9f7; --oc-fg:#262521; --oc-muted:#696960;
      --oc-border:rgba(229,225,222,.75); --oc-primary:#b35017;
      --oc-warning:#886914; --oc-error:#b7493f; --oc-elevated:#f3f2f0;
      --oc-hover:rgba(38,37,33,.08); --oc-font:system-ui,sans-serif; --oc-radius:8px;
    }
    ${sectionCss}
  </style></head><body>
    <div id="root"${withBodyRefresh ? ' class="body-refresh"' : ""}>${content}</div>
  </body></html>`;

const azureMarkup = (): string =>
  renderProvider(azureProvider(), DEFAULT_SELECTION, AZURE_NOW);

const providerMarkup = (reverse = false): string =>
  (reverse ? [otherProvider(), azureProvider()] : [azureProvider(), otherProvider()])
    .map((provider) => renderProvider(provider, DEFAULT_SELECTION, AZURE_NOW))
    .join("");

const azurePage = (withBodyRefresh = false): string =>
  panelPage(azureMarkup(), withBodyRefresh);

const bindInfoDisclosures = async (page: import("@playwright/test").Page): Promise<void> => {
  await page.addScriptTag({
    content: `window.__providerInfo = (${bindProviderInfoDisclosures.toString()})(document.getElementById("root"), () => {});`,
  });
};

const simulatePollRender = async (
  page: import("@playwright/test").Page,
  markup: string,
): Promise<void> => {
  await page.evaluate((html) => {
    const active = document.activeElement;
    const focusedId = active instanceof Element &&
      active.matches(".quota-info-trigger, .quota-warning-trigger") ? active.id : "";
    const root = document.getElementById("root");
    if (!root) throw new Error("Missing root");
    root.innerHTML = html;
    (window as unknown as { __providerInfo?: { sync: () => void } }).__providerInfo?.sync();
    if (focusedId) document.getElementById(focusedId)?.focus({ preventScroll: true });
  }, markup);
};

const tokens = {
  light: {
    bg: "#faf9f7",
    fg: "#262521",
    muted: "#696960",
    border: "rgba(229,225,222,.75)",
    primary: "#b35017",
    warning: "#886914",
    error: "#b7493f",
    elevated: "#f3f2f0",
    hover: "rgba(38,37,33,.08)",
  },
  dark: {
    bg: "#0e0c0b",
    fg: "#ebe7dc",
    muted: "#9a978d",
    border: "rgba(36,35,35,.75)",
    primary: "#da7c47",
    warning: "#c67f13",
    error: "#da5b4a",
    elevated: "#1b1918",
    hover: "rgba(235,231,220,.08)",
  },
} as const;

const pageFor = (theme: keyof typeof tokens, withBars: boolean): string => {
  const t = tokens[theme];
  const bars = withBars
    ? renderProvider(
        {
          connectionId: "fixture",
          kind: "tavily",
          label: "Tavily",
          state: "ok",
          refreshing: false,
          windows: [
            { id: "default", label: "Default", remainingPercent: 90, resetAt: RESET, durationSeconds: 86_400 },
            { id: "warning", label: "Warning", remainingPercent: 25, resetAt: RESET, durationSeconds: 86_400 },
            { id: "danger", label: "Danger", remainingPercent: 5, resetAt: RESET, durationSeconds: 86_400 },
          ],
          caps: [{ id: "cap", label: "Spend", used: 12, limit: 50, unit: "USD" }],
          balances: [{ id: "balance", label: "Credit", value: 11, unit: "USD" }],
        },
        DEFAULT_SELECTION,
        NOW,
      )
    : "";
  return `<!doctype html><html data-theme="${theme}"><head><meta charset="utf-8">
    <style>
      :root {
        --oc-bg:${t.bg}; --oc-fg:${t.fg}; --oc-muted:${t.muted};
        --oc-border:${t.border}; --oc-primary:${t.primary};
        --oc-warning:${t.warning}; --oc-error:${t.error};
        --oc-elevated:${t.elevated}; --oc-hover:${t.hover};
        --oc-font:system-ui,sans-serif; --oc-radius:8px;
      }
      ${sectionCss}
      ${settingsCss}
    </style></head><body><div id="root">
      ${renderProviderSection()}
      ${bars}
    </div></body></html>`;
};

const color = (value: string) => {
  const match = value.match(/rgba?\(([^)]+)\)/);
  if (!match) return null;
  const parts = match[1].split(",").map(Number);
  return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : 1 };
};

const composite = (fg: { r: number; g: number; b: number; a: number }, bg: { r: number; g: number; b: number; a: number }) => ({
  r: fg.r * fg.a + bg.r * (1 - fg.a),
  g: fg.g * fg.a + bg.g * (1 - fg.a),
  b: fg.b * fg.a + bg.b * (1 - fg.a),
  a: 1,
});

const luminance = (value: { r: number; g: number; b: number }) => {
  const channel = (raw: number) => {
    const v = raw / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(value.r) + 0.7152 * channel(value.g) + 0.0722 * channel(value.b);
};

const contrast = (a: { r: number; g: number; b: number }, b: { r: number; g: number; b: number }) => {
  const left = luminance(a);
  const right = luminance(b);
  return (Math.max(left, right) + 0.05) / (Math.min(left, right) + 0.05);
};

for (const theme of ["light", "dark"] as const) {
  test(`${theme} theme meets text and bar contrast`, async ({ page }) => {
    await page.setContent(pageFor(theme, true));
    const result = await page.evaluate(() => {
      const parse = (value: string) => {
        const match = value.match(/rgba?\(([^)]+)\)/);
        if (!match) return null;
        const parts = match[1].split(",").map(Number);
        return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : 1 };
      };
      const style = (selector: string, prop: string) => {
        const element = document.querySelector(selector);
        return element ? getComputedStyle(element)[prop as "color"] : null;
      };
      const body = parse(getComputedStyle(document.body).backgroundColor);
      const section = parse(style(".quota-settings-section", "backgroundColor") ?? "") ?? body;
      const text = (selector: string) => parse(style(selector, "color") ?? "");
      const bars = [...document.querySelectorAll(".quota-bar")].map((bar) => {
        const fill = bar.querySelector(".quota-fill");
        const track = parse(getComputedStyle(bar).backgroundColor);
        return {
          fill: fill ? parse(getComputedStyle(fill).backgroundColor) : null,
          track,
          state: bar.className,
        };
      });
      return {
        body,
        section,
        text: {
          note: text(".quota-section-note"),
          muted: text(".quota-muted"),
          value: text(".quota-value"),
          reset: text(".quota-reset"),
        },
        bars,
      };
    });
    expect(result.body).not.toBeNull();
    const background = result.section ?? result.body!;
    for (const value of Object.values(result.text)) {
      if (!value) continue;
      expect(contrast(composite(value, background), background)).toBeGreaterThanOrEqual(4.5);
    }
    for (const bar of result.bars) {
      if (!bar.fill || !bar.track) continue;
      expect(contrast(composite(bar.fill, background), composite(bar.track, background))).toBeGreaterThanOrEqual(3);
    }
  });
}

test("settings has no manual provider key form", async ({ page }) => {
  await page.setContent(pageFor("light", false));
  await expect(page.locator('input[name="apiKey"]')).toHaveCount(0);
  await expect(page.locator('select[name="kind"]')).toHaveCount(0);
  await expect(page.locator('[data-action="save-connection"]')).toHaveCount(0);
  await expect(page.getByText("Manage provider sign-ins and keys in OpenCode.")).toBeVisible();
});

test("settings provider table shows auth errors without listing unconfigured providers", async ({ page }) => {
  const t = tokens.light;
  const snapshot = {
    version: 1 as const,
    generatedAt: "2026-11-23T12:00:00Z",
    providers: [
      {
        connectionId: "bridge-exa",
        kind: "exa" as const,
        label: "Exa",
        state: "error" as const,
        windows: [],
        caps: [],
        balances: [],
        refreshing: false,
        error: {
          code: "auth" as const,
          message: "Exa needs a Team Management service key in OpenCode to read credits.",
        },
      },
      {
        connectionId: "bridge-codex",
        kind: "codex" as const,
        label: "OpenAI",
        state: "error" as const,
        windows: [],
        caps: [],
        balances: [],
        refreshing: false,
        error: {
          code: "auth" as const,
          message: "OpenAI rejected the sign-in. Sign in again in OpenCode, then refresh.",
        },
      },
      {
        connectionId: "bridge-opencode-go",
        kind: "opencode-go" as const,
        label: "OpenCode Go",
        state: "unconfigured" as const,
        windows: [],
        caps: [],
        balances: [],
        refreshing: false,
        error: { code: "not_configured" as const, message: "Sign in through OpenCode." },
      },
    ],
  };
  await page.setContent(`<!doctype html><html lang="en"><head><meta charset="utf-8">
    <style>
      :root {
        --oc-bg:${t.bg}; --oc-fg:${t.fg}; --oc-muted:${t.muted};
        --oc-border:${t.border}; --oc-primary:${t.primary};
        --oc-warning:${t.warning}; --oc-error:${t.error};
        --oc-elevated:${t.elevated}; --oc-hover:${t.hover};
        --oc-font:system-ui,sans-serif; --oc-radius:8px;
      }
      ${sectionCss}${settingsCss}
    </style></head><body><div id="root">${renderProviderSection(snapshot)}</div></body></html>`);
  await page.setViewportSize({ width: 360, height: 700 });
  await expect(page.getByRole("table")).toHaveCount(1);
  await expect(page.getByText("Authentication failed")).toBeVisible();
  await expect(page.getByText("Warning")).toBeVisible();
  await expect(page.getByText("Team Management service key")).toBeVisible();
  await expect(page.locator('[data-provider-row="bridge-opencode-go"]')).toHaveCount(0);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  );
  expect(overflow).toBe(false);
});

test("provider header covers the logo-to-name gap and swaps in the chevron", async ({ page }) => {
  await page.setContent(pageFor("light", true));
  const button = page.locator(".quota-provider-toggle").first();
  await expect(button).toHaveAttribute("aria-expanded", "true");

  await button.hover();
  await expect(button.locator(".quota-provider-chevron")).toBeVisible();
  await expect(button.locator(".quota-provider-logo")).toBeHidden();

  const box = await button.boundingBox();
  const icon = await button.locator(".quota-provider-icon").boundingBox();
  const name = await button.locator(".quota-provider-name").boundingBox();
  expect(box && icon && name).toBeTruthy();
  if (!box || !icon || !name) return;
  const gapX = (icon.x + icon.width + name.x) / 2;
  expect(gapX).toBeGreaterThanOrEqual(box.x);
  expect(gapX).toBeLessThanOrEqual(box.x + box.width);
  await page.evaluate(() => {
    const target = document.querySelector<HTMLButtonElement>(".quota-provider-toggle");
    target?.addEventListener("click", () => {
      target.setAttribute(
        "aria-expanded",
        target.getAttribute("aria-expanded") === "true" ? "false" : "true",
      );
    });
  });
  await page.mouse.click(gapX, name.y + name.height / 2);
  await expect(button).toHaveAttribute("aria-expanded", "false");
});

test("shared display controls and transient/stale statuses are accessible", async ({ page }) => {
  const snapshot = {
    version: 1 as const,
    generatedAt: "2026-11-23T12:00:00Z",
    providers: [
      {
        connectionId: "bridge-openrouter",
        kind: "openrouter" as const,
        label: "OpenRouter",
        state: "error" as const,
        windows: [],
        caps: [],
        balances: [],
        refreshing: false,
        error: {
          code: "network" as const,
          message:
            "OpenRouter did not respond. This message is intentionally long to verify that status text wraps inside the Quotas panel instead of overflowing.",
        },
      },
      {
        connectionId: "bridge-codex",
        kind: "codex" as const,
        label: "OpenAI",
        state: "ok" as const,
        windows: [{
          id: "primary",
          label: "5h",
          remainingPercent: 35,
          resetAt: "2026-11-23T11:59:00Z",
          durationSeconds: 18_000,
        }],
        caps: [],
        balances: [],
        fetchedAt: "2026-11-23T11:00:00Z",
        refreshing: false,
        error: {
          code: "provider_error" as const,
          message: "The OpenCode plugin is unavailable; showing the last reading.",
        },
      },
    ],
  };
  const content = `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <style>${sectionCss}${settingsCss}</style></head><body><div id="root">
      ${renderSelector(snapshot, DEFAULT_SELECTION)}
      ${snapshot.providers.map((provider) => renderProvider(provider, DEFAULT_SELECTION, NOW)).join("")}
    </div></body></html>`;
  await page.setContent(content);
  await page.setViewportSize({ width: 320, height: 700 });

  await expect(page.locator("[data-quota-display]")).toHaveCount(1);
  await expect(page.locator("[data-cutoff]")).toHaveCount(1);
  await expect(page.locator("[data-reset-time]")).toHaveCount(1);
  await expect(page.locator('[data-action="move-provider-up"]')).toHaveCount(2);
  await expect(page.locator("[data-collapsed-quota]")).toHaveCount(1);
  await expect(page.locator('[data-provider="bridge-codex"] .quota-provider-toggle')).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await expect(page.locator('[data-provider="bridge-codex"] .quota-historical')).toHaveCount(1);
  await expect(page.locator('[data-provider="bridge-codex"] .quota-historical')).toHaveAttribute(
    "data-historical",
    "true",
  );
  const networkWarning = page.getByRole("button", { name: "OpenRouter quota warning" });
  const networkDetails = page.locator("#quota-warning-provider-bridge-openrouter-details");
  const staleWarning = page.getByRole("button", { name: "OpenAI quota warning" });
  const staleDetails = page.locator("#quota-warning-provider-bridge-codex-details");
  await expect(networkWarning).toBeVisible();
  await expect(networkDetails).toBeHidden();
  await expect(staleDetails).toBeHidden();
  const staleBeforeHover = await staleWarning.boundingBox();
  const bodyBeforeHover = await page.locator("body").boundingBox();
  await networkWarning.hover();
  await expect(networkDetails).toBeVisible();
  await expect(networkDetails).toContainText("OpenRouter did not respond");
  expect(await staleWarning.boundingBox()).toEqual(staleBeforeHover);
  expect(await page.locator("body").boundingBox()).toEqual(bodyBeforeHover);
  await expect(networkDetails).toHaveCSS("position", "absolute");
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  );
  expect(overflow).toBe(false);
  await networkDetails.hover();
  await expect(networkDetails).toBeVisible();
  await page.locator("h3").first().hover({ position: { x: 10, y: 5 } });
  await expect(networkDetails).toBeHidden();
  await expect(page.locator('[data-provider="bridge-openrouter"] .quota-bar')).toHaveCount(0);
  await page.getByRole("button", { name: "OpenAI", exact: true }).focus();
  await page.keyboard.press("Tab");
  await expect(staleWarning).toBeFocused();
  await expect(staleDetails).toBeVisible();
  await expect(staleWarning).toHaveAccessibleDescription(/showing the last reading/);
  await page.keyboard.press("Tab");
  await expect(staleDetails).toBeHidden();
  await expect(page.locator('[data-provider="bridge-codex"] .quota-benchmark')).toHaveCount(0);
  await expect(page.locator('[data-provider="bridge-codex"] [role="img"]')).toHaveAttribute(
    "aria-label",
    /last sampled 35% remaining/,
  );
});

test("section frame stays transparent over the host panel surface", async ({ page }) => {
  await page.setContent(`<!doctype html><html style="background:rgb(35,35,52)"><head><meta charset="utf-8">
    <style>${sectionCss}</style></head><body><div id="root"></div></body></html>`);
  expect(await page.locator("body").evaluate((body) => getComputedStyle(body).backgroundColor))
    .toBe("rgba(0, 0, 0, 0)");
});

test("representative bars render warning, danger, and a benchmark", async ({ page }) => {
  await page.setContent(pageFor("light", true));
  await expect(page.locator(".quota-bar.state-warning")).toHaveCount(1);
  await expect(page.locator(".quota-bar.state-danger")).toHaveCount(1);
  await expect(page.locator(".quota-bar.state-default")).toHaveCount(1);
  await expect(page.locator(".quota-benchmark")).toHaveCount(3);
});

test("Azure cost info disclosure opens on hover, focus, or click and dismisses Escape/outside", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.setContent(azurePage());
  await bindInfoDisclosures(page);
  const info = page.getByRole("button", { name: "About Azure cost data" });
  const tooltip = page.locator("#quota-info-bridge-azure-cost-details");
  await expect(info).toHaveCount(1);
  await expect(info).toHaveAccessibleName("About Azure cost data");
  await expect(info).toHaveAccessibleDescription(AZURE_NOTE);
  await expect(tooltip).toBeHidden();

  const hitbox = await info.boundingBox();
  expect(hitbox).toBeTruthy();
  if (!hitbox) return;
  expect(hitbox.width).toBeGreaterThanOrEqual(24);
  expect(hitbox.height).toBeGreaterThanOrEqual(24);

  await info.hover();
  await expect(tooltip).toBeVisible();
  await expect(tooltip).toHaveText(AZURE_NOTE);
  const tooltipBox = await tooltip.boundingBox();
  const viewport = page.viewportSize();
  expect(tooltipBox && viewport && tooltipBox.x >= 0 &&
    tooltipBox.x + tooltipBox.width <= viewport.width + 1).toBe(true);
  expect(await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  )).toBe(false);
  await page.mouse.move(2, 2);
  await expect(tooltip).toBeHidden();

  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(info).toBeFocused();
  await expect(tooltip).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tooltip).toBeHidden();

  await info.click();
  await expect(tooltip).toBeVisible();
  await page.mouse.click(2, 2);
  await expect(tooltip).toBeHidden();
});

test("Azure cost info disclosure opens on touch tap and dismisses on outside tap", async ({ browser }) => {
  const context = await browser.newContext({ hasTouch: true, viewport: { width: 320, height: 640 } });
  const page = await context.newPage();
  try {
    await page.setContent(azurePage());
    await bindInfoDisclosures(page);
    const info = page.locator("#quota-info-bridge-azure-cost");
    const tooltip = page.locator("#quota-info-bridge-azure-cost-details");
    await info.tap();
    await expect(tooltip).toBeVisible();
    await expect(info).toHaveAttribute("data-open", "true");
    await simulatePollRender(page, azureMarkup());
    await expect(info).toHaveAttribute("data-open", "true");
    await expect(tooltip).toBeVisible();
    await page.touchscreen.tap(2, 2);
    await expect(tooltip).toBeHidden();
    await expect(info).toHaveAttribute("data-dismissed", "true");
    await simulatePollRender(page, azureMarkup());
    await expect(info).toHaveAttribute("data-dismissed", "true");
    await expect(tooltip).toBeHidden();
    await info.tap();
    await expect(tooltip).toBeVisible();
    await expect(info).toHaveAttribute("data-open", "true");
  } finally {
    await context.close();
  }
});

test("provider info disclosure state survives full poll re-renders and cleanup", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 700 });
  await page.setContent(panelPage(providerMarkup(false)));
  await bindInfoDisclosures(page);
  const info = () => page.locator("#quota-info-bridge-azure-cost");
  const tooltip = () => page.locator("#quota-info-bridge-azure-cost-details");
  const otherInfo = () => page.locator("#quota-info-bridge-openrouter");
  const otherTooltip = () => page.locator("#quota-info-bridge-openrouter-details");

  // Hover opens without pinning; leaving closes.
  await info().hover();
  await expect(tooltip()).toBeVisible();
  await page.mouse.move(2, 2);
  await expect(tooltip()).toBeHidden();

  // Click pins; a poll that replaces every provider node keeps it pinned.
  await info().click();
  await expect(tooltip()).toBeVisible();
  await expect(info()).toHaveAttribute("data-open", "true");
  await page.mouse.move(2, 2);
  await simulatePollRender(page, providerMarkup(true));
  await expect(info()).toHaveAttribute("data-open", "true");
  await expect(tooltip()).toBeVisible();
  await expect(otherTooltip()).toBeHidden();
  await expect(otherInfo()).not.toHaveAttribute("data-open", "true");

  // Outside tap dismisses; a poll keeps it dismissed and hover does not reopen.
  await page.mouse.click(2, 2);
  await expect(tooltip()).toBeHidden();
  await expect(info()).toHaveAttribute("data-dismissed", "true");
  await simulatePollRender(page, providerMarkup(false));
  await expect(info()).toHaveAttribute("data-dismissed", "true");
  await expect(tooltip()).toBeHidden();
  await info().hover();
  await expect(tooltip()).toBeHidden();
  await page.mouse.move(2, 2);

  // Reopen, Escape via keyboard, then poll focus restoration keeps it dismissed.
  await info().click();
  await expect(tooltip()).toBeVisible();
  await expect(info()).not.toHaveAttribute("data-dismissed", "true");
  await page.mouse.move(2, 2);
  await page.locator(".quota-provider-toggle").first().focus();
  await page.keyboard.press("Tab");
  await expect(info()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(tooltip()).toBeHidden();
  await expect(info()).toHaveAttribute("data-dismissed", "true");
  await simulatePollRender(page, providerMarkup(true));
  await expect(info()).toBeFocused();
  await expect(info()).toHaveAttribute("data-dismissed", "true");
  await expect(tooltip()).toBeHidden();

  // Explicit keyboard activation reopens; pinned state still survives a poll.
  await page.keyboard.press("Enter");
  await expect(tooltip()).toBeVisible();
  await expect(info()).toHaveAttribute("data-open", "true");
  await expect(info()).not.toHaveAttribute("data-dismissed", "true");
  await simulatePollRender(page, providerMarkup(false));
  await expect(info()).toBeFocused();
  await expect(info()).toHaveAttribute("data-open", "true");
  await expect(tooltip()).toBeVisible();

  // Opening another provider closes Azure without losing per-provider identity.
  await otherInfo().click();
  await expect(otherTooltip()).toBeVisible();
  await expect(tooltip()).toBeHidden();
  await expect(otherInfo()).toHaveAttribute("data-open", "true");
  await expect(info()).not.toHaveAttribute("data-open", "true");
  await page.mouse.move(2, 2);
  await simulatePollRender(page, providerMarkup(true));
  await expect(otherTooltip()).toBeVisible();
  await expect(tooltip()).toBeHidden();

  // Destroy clears state and removes listeners; later renders do not revive it.
  await page.evaluate(() => {
    (window as unknown as { __providerInfo?: { destroy: () => void } }).__providerInfo?.destroy();
  });
  await page.mouse.move(2, 2);
  await expect(otherTooltip()).toBeHidden();
  await simulatePollRender(page, providerMarkup(false));
  await otherInfo().click();
  await page.mouse.move(2, 2);
  await expect(otherInfo()).not.toHaveAttribute("data-open", "true");
  await expect(otherTooltip()).toBeHidden();
});

test("Azure cost row visibly shows relative and absolute reset times without clipping", async ({ page }) => {
  const resetAt = "2027-01-01T00:00:00.000Z";
  const cases = [
    {
      mode: "relative",
      selection: DEFAULT_SELECTION,
      expectedShort: formatResetShort(resetAt, "relative", AZURE_NOW),
      expectedFull: formatReset(resetAt, "relative", AZURE_NOW),
    },
    {
      mode: "absolute",
      selection: { ...DEFAULT_SELECTION, resetTime: "absolute" as const },
      expectedShort: formatResetShort(resetAt, "absolute", AZURE_NOW),
      expectedFull: formatReset(resetAt, "absolute", AZURE_NOW),
    },
  ];
  for (const entry of cases) {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.setContent(panelPage(renderProvider(azureProvider(), entry.selection, AZURE_NOW)));
    const provider = page.locator('[data-provider="bridge-azure-cost"]');
    const reset = provider.locator(".quota-reset");
    const expectedTitle = entry.mode === "relative"
      ? `Budget resets ${entry.expectedFull}`
      : `Budget resets on ${entry.expectedFull}`;
    await expect(reset).toBeVisible();
    await expect(reset).toHaveText(entry.expectedShort);
    await expect(reset).toHaveAttribute("title", expectedTitle);
    const barLabel = await provider.locator(".quota-bar").getAttribute("aria-label");
    expect(barLabel).toContain("Monthly 34% remaining, $273.94 remaining of $800 monthly budget");
    expect(barLabel).toContain(expectedTitle);

    for (const width of [320, 250]) {
      await page.setViewportSize({ width, height: 640 });
      await expect(reset).toBeVisible();
      const geometry = await page.evaluate(() => {
        const reset = document.querySelector<HTMLElement>('[data-provider="bridge-azure-cost"] .quota-reset')!;
        const row = document.querySelector<HTMLElement>('[data-provider="bridge-azure-cost"] .quota-row-window')!;
        const rect = reset.getBoundingClientRect();
        const rowRect = row.getBoundingClientRect();
        return {
          computedDisplay: getComputedStyle(reset).display,
          computedVisibility: getComputedStyle(reset).visibility,
          left: rect.left,
          right: rect.right,
          width: rect.width,
          rowLeft: rowRect.left,
          rowRight: rowRect.right,
          scrollWidth: reset.scrollWidth,
          clientWidth: reset.clientWidth,
        };
      });
      expect(geometry.computedDisplay).not.toBe("none");
      expect(geometry.computedVisibility).not.toBe("hidden");
      expect(geometry.width).toBeGreaterThan(0);
      expect(geometry.left).toBeGreaterThanOrEqual(geometry.rowLeft - 0.5);
      expect(geometry.right).toBeLessThanOrEqual(geometry.rowRight + 0.5);
      expect(geometry.scrollWidth).toBeLessThanOrEqual(geometry.clientWidth + 1);
      expect(await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      )).toBe(false);
      await expect(reset).toHaveText(entry.expectedShort);
    }
  }
});

test("Azure cached cost stays fresh at 20 minutes and 2 hours, then goes historical after five hours", async ({ page }) => {
  const azureWindow = azureProvider().windows[0]!;
  const azureFetchedAt = new Date(AZURE_NOW).toISOString();
  const baseAzure: ProviderSnapshot = { ...azureProvider(), fetchedAt: azureFetchedAt };
  const other: ProviderSnapshot = { ...otherProvider(), fetchedAt: azureFetchedAt };
  const asServiceSnapshot = (provider: ProviderSnapshot, at: number): ProviderSnapshot => {
    if (!isStaleSample(provider, at)) return provider;
    return {
      ...provider,
      error: { code: "provider_error", message: staleMessageFor(provider) },
    };
  };

  const atOther = AZURE_NOW + 11 * 60_000;
  expect(isStaleSample(other, atOther)).toBe(true);
  expect(staleMessageFor(other)).toBe("The last reading is more than ten minutes old.");
  const staleOther = asServiceSnapshot(other, atOther);
  await page.setContent(panelPage(renderProvider(staleOther, DEFAULT_SELECTION, atOther)));
  await expect(page.locator('[data-provider="bridge-openrouter"] .quota-historical')).toHaveCount(1);

  for (const elapsed of [20 * 60_000, 2 * 60 * 60_000]) {
    const now = AZURE_NOW + elapsed;
    expect(isStaleSample(baseAzure, now)).toBe(false);
    const azure = asServiceSnapshot(baseAzure, now);
    for (const selection of [
      DEFAULT_SELECTION,
      { ...DEFAULT_SELECTION, resetTime: "absolute" as const },
    ]) {
      await page.setViewportSize({ width: 320, height: 640 });
      await page.setContent(panelPage(renderProvider(azure, selection, now)));
      const row = page.locator('[data-provider="bridge-azure-cost"] .quota-row-window');
      await expect(page.locator(".quota-historical")).toHaveCount(0);
      await expect(page.locator(".quota-benchmark")).toHaveCount(1);
      const reset = row.locator(".quota-reset");
      const expectedShort = formatResetShort(azureWindow.resetAt!, selection.resetTime, now);
      const expectedFull = formatReset(azureWindow.resetAt!, selection.resetTime, now);
      const expectedTitle = selection.resetTime === "absolute"
        ? `Budget resets on ${expectedFull}`
        : `Budget resets ${expectedFull}`;
      await expect(reset).toBeVisible();
      await expect(reset).toHaveText(expectedShort);
      await expect(reset).toHaveAttribute("title", expectedTitle);
      const barLabel = await row.locator(".quota-bar").getAttribute("aria-label");
      expect(barLabel).toContain("Monthly 34% remaining, $273.94 remaining of $800 monthly budget");
      expect(barLabel).toContain(expectedTitle);
      const geometry = await reset.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        return {
          width: rect.width,
          scrollWidth: element.scrollWidth,
          clientWidth: element.clientWidth,
        };
      });
      expect(geometry.width).toBeGreaterThan(0);
      expect(geometry.scrollWidth).toBeLessThanOrEqual(geometry.clientWidth + 1);
      expect(await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      )).toBe(false);
    }
  }

  const staleAt = AZURE_NOW + AZURE_COST_STALE_AFTER_MS;
  expect(isStaleSample(baseAzure, staleAt)).toBe(true);
  expect(baseAzure.fetchedAt).toBe(azureFetchedAt);
  const staleAzure = asServiceSnapshot(baseAzure, staleAt);
  expect(staleAzure.error?.message).toBe("The last reading is more than five hours old.");
  await page.setViewportSize({ width: 320, height: 640 });
  await page.setContent(panelPage(renderProvider(staleAzure, DEFAULT_SELECTION, staleAt)));
  await expect(page.locator(".quota-historical")).toHaveCount(1);
  await expect(page.locator(".quota-row-window")).toHaveAttribute("data-historical", "true");
  await expect(page.locator(".quota-benchmark")).toHaveCount(0);
  await expect(page.locator(".quota-warning-trigger")).toHaveCount(1);
  expect(await page.locator(".quota-warning-tooltip").textContent()).toContain("five hours old");
});

test("Azure cached ok row with a 429 error keeps future reset countdown and last-known semantics", async ({ page }) => {
  const azureWindow = azureProvider().windows[0]!;
  const resetAt = azureWindow.resetAt!;
  const base: ProviderSnapshot = {
    ...azureProvider(),
    fetchedAt: new Date(AZURE_NOW - 2 * 60 * 60_000).toISOString(),
    error: {
      code: "provider_error",
      message: "Azure rate limited the cost request. Wait before trying again.",
    },
  };
  for (const selection of [
    DEFAULT_SELECTION,
    { ...DEFAULT_SELECTION, resetTime: "absolute" as const },
  ]) {
    const short = formatResetShort(resetAt, selection.resetTime, AZURE_NOW);
    const full = formatReset(resetAt, selection.resetTime, AZURE_NOW);
    const description = selection.resetTime === "absolute"
      ? `Last known reset on ${full}`
      : `Last known reset ${full}`;
    await page.setViewportSize({ width: 320, height: 640 });
    await page.setContent(panelPage(renderProvider(base, selection, AZURE_NOW)));
    const provider = page.locator('[data-provider="bridge-azure-cost"]');
    const row = provider.locator(".quota-row-window");
    const reset = row.locator(".quota-reset");
    await expect(row).toHaveClass(/quota-historical/);
    await expect(row).toHaveAttribute("data-historical", "true");
    await expect(provider.locator(".quota-warning-trigger")).toHaveCount(1);
    await expect(provider.locator(".quota-benchmark")).toHaveCount(0);
    await expect(reset).toBeVisible();
    await expect(reset).toHaveText(short);
    await expect(reset).not.toHaveText("past");
    await expect(reset).toHaveAttribute("title", description);
    await expect(row.locator(".quota-bar")).toHaveAttribute(
      "aria-label",
      `Monthly last sampled 34% remaining. ${description}`,
    );
    for (const width of [320, 250]) {
      await page.setViewportSize({ width, height: 640 });
      await expect(reset).toBeVisible();
      const geometry = await page.evaluate(() => {
        const reset = document.querySelector<HTMLElement>('[data-provider="bridge-azure-cost"] .quota-reset')!;
        const row = document.querySelector<HTMLElement>('[data-provider="bridge-azure-cost"] .quota-row-window')!;
        const rect = reset.getBoundingClientRect();
        const rowRect = row.getBoundingClientRect();
        return {
          left: rect.left,
          right: rect.right,
          width: rect.width,
          rowLeft: rowRect.left,
          rowRight: rowRect.right,
          scrollWidth: reset.scrollWidth,
          clientWidth: reset.clientWidth,
        };
      });
      expect(geometry.width).toBeGreaterThan(0);
      expect(geometry.left).toBeGreaterThanOrEqual(geometry.rowLeft - 0.5);
      expect(geometry.right).toBeLessThanOrEqual(geometry.rowRight + 0.5);
      expect(geometry.scrollWidth).toBeLessThanOrEqual(geometry.clientWidth + 1);
      await expect(reset).toHaveText(short);
    }
  }

  const expired: ProviderSnapshot = {
    ...base,
    windows: [{ ...azureWindow, resetAt: "2026-12-30T08:00:00.000Z" }],
  };
  await page.setViewportSize({ width: 320, height: 640 });
  await page.setContent(panelPage(renderProvider(expired, DEFAULT_SELECTION, AZURE_NOW)));
  const provider = page.locator('[data-provider="bridge-azure-cost"]');
  const reset = provider.locator(".quota-reset");
  await expect(provider.locator(".quota-historical")).toHaveCount(1);
  await expect(provider.locator(".quota-benchmark")).toHaveCount(0);
  await expect(reset).toHaveText("past");
  await expect(reset).toHaveAttribute("title", "The reset time has passed.");
  await expect(provider.locator(".quota-bar")).toHaveAttribute(
    "aria-label",
    /last sampled 34% remaining.*The reset time has passed\.$/,
  );

  const otherBase = otherProvider();
  const otherResetAt = otherBase.windows[0]!.resetAt!;
  const other: ProviderSnapshot = {
    ...otherBase,
    fetchedAt: new Date(AZURE_NOW - 2 * 60 * 60_000).toISOString(),
    error: { code: "provider_error", message: "Bridge unavailable." },
  };
  for (const selection of [
    DEFAULT_SELECTION,
    { ...DEFAULT_SELECTION, resetTime: "absolute" as const },
  ]) {
    const short = formatResetShort(otherResetAt, selection.resetTime, AZURE_NOW);
    const full = formatReset(otherResetAt, selection.resetTime, AZURE_NOW);
    const description = selection.resetTime === "absolute"
      ? `Last known reset on ${full}`
      : `Last known reset ${full}`;
    await page.setContent(panelPage(renderProvider(other, selection, AZURE_NOW)));
    const otherProviderRow = page.locator('[data-provider="bridge-openrouter"]');
    await expect(otherProviderRow.locator(".quota-historical")).toHaveCount(1);
    await expect(otherProviderRow.locator(".quota-benchmark")).toHaveCount(0);
    const otherReset = otherProviderRow.locator(".quota-reset");
    await expect(otherReset).toBeVisible();
    await expect(otherReset).toHaveText(short);
    await expect(otherReset).toHaveAttribute("title", description);
    await expect(otherProviderRow.locator(".quota-bar")).toHaveAttribute(
      "aria-label",
      `Primary last sampled 50% remaining. ${description}`,
    );
  }
});

test("Azure cost row stays compact without overlap and wraps its reset when narrow", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.setContent(azurePage(true));
  await expect(page.locator(".quota-label")).toHaveText("Monthly");
  await expect(page.locator(".quota-window-status")).toHaveCount(0);
  const rowText = await page.locator(".quota-row-window").innerText();
  expect(rowText).not.toContain(AZURE_NOTE);
  expect(rowText).toContain("$273.94");
  expect(rowText).toContain("$800");
  expect(rowText).not.toContain("$800.00");
  expect(rowText).toContain("1d 15h");

  const boxes = await page.evaluate(() => {
    const box = (selector: string) => {
      const rect = document.querySelector(selector)?.getBoundingClientRect();
      return rect
        ? { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width }
        : null;
    };
    return {
      label: box(".quota-label"),
      bar: box(".quota-bar"),
      value: box(".quota-value"),
      reset: box(".quota-reset"),
    };
  });
  expect(boxes.label && boxes.bar && boxes.value && boxes.reset).toBeTruthy();
  if (!boxes.label || !boxes.bar || !boxes.value || !boxes.reset) return;
  expect(boxes.label.right).toBeLessThanOrEqual(boxes.bar.left + 0.5);
  expect(boxes.bar.width).toBeGreaterThanOrEqual(40);
  expect(boxes.bar.right).toBeLessThanOrEqual(boxes.value.left + 0.5);
  expect(boxes.value.right).toBeLessThanOrEqual(boxes.reset.left + 0.5);
  const center = (box: { top: number; bottom: number }) => (box.top + box.bottom) / 2;
  expect(Math.abs(center(boxes.label) - center(boxes.value))).toBeLessThan(6);
  expect(await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  )).toBe(false);

  const styles = await page.evaluate(() => {
    const current = getComputedStyle(document.querySelector(".quota-value-current")!);
    const limit = getComputedStyle(document.querySelector(".quota-value-limit")!);
    const value = getComputedStyle(document.querySelector(".quota-value")!);
    return {
      currentColor: current.color,
      limitColor: limit.color,
      currentWeight: Number(current.fontWeight),
      numeric: value.fontVariantNumeric,
    };
  });
  expect(styles.currentColor).not.toBe(styles.limitColor);
  expect(styles.currentWeight).toBeGreaterThanOrEqual(500);
  expect(styles.numeric).toContain("tabular-nums");

  await page.setViewportSize({ width: 250, height: 640 });
  const narrow = await page.evaluate(() => {
    const box = (selector: string) => {
      const rect = document.querySelector(selector)?.getBoundingClientRect();
      return rect
        ? { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width }
        : null;
    };
    return {
      label: box(".quota-label"),
      bar: box(".quota-bar"),
      value: box(".quota-value"),
      reset: box(".quota-reset"),
    };
  });
  expect(narrow.label && narrow.bar && narrow.value && narrow.reset).toBeTruthy();
  if (!narrow.label || !narrow.bar || !narrow.value || !narrow.reset) return;
  const overlaps = (
    a: { left: number; right: number; top: number; bottom: number },
    b: { left: number; right: number; top: number; bottom: number },
  ) => a.left < b.right - 0.5 && b.left < a.right - 0.5 &&
    a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
  expect(overlaps(narrow.label, narrow.bar)).toBe(false);
  expect(overlaps(narrow.bar, narrow.value)).toBe(false);
  expect(overlaps(narrow.value, narrow.reset)).toBe(false);
  expect(narrow.reset.top).toBeGreaterThan(narrow.label.top + 2);
  expect(narrow.bar.width).toBeGreaterThanOrEqual(40);
  expect(await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  )).toBe(false);
});
