import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { SettingsService } from "../../src/service/settings.ts";
import { DEFAULT_SELECTION } from "../../src/core/types.ts";
import { bridgeProviderFixture } from "../fixtures/bridge.ts";

const origin = "https://quota.persistence.test";
const snapshot = {
  version: 1,
  generatedAt: new Date().toISOString(),
  providers: [bridgeProviderFixture(3), bridgeProviderFixture(4), bridgeProviderFixture(0, "error")],
};
const sectionCss = readFileSync(new URL("../../src/section/style.css", import.meta.url), "utf8");
const hostPage = `<!doctype html>
  <meta charset="utf-8">
  <div id="host-controls" style="display:flex;min-height:24px;align-items:center"></div>
  <script>
    const tokens = Object.fromEntries(
      ("background elevated foreground muted subtle border hover selection focus primary mutedSurface " +
       "elevatedForeground active selectionForeground primaryForeground primaryText successText warningText " +
       "errorText infoText success warning error info font mono radius").split(" ").map(key => [key, "#777"])
    );
    const ready = {
      theme: { mode: "light", tokens }, locale: "en", directory: "/first", session: null,
      surface: "status", connection: { connected: false, account: "" }, settings: {}, item: null,
      features: { statusControls: true },
    };
    addEventListener("project-switch", (event) => {
      document.getElementById("host-controls").replaceChildren();
      ready.directory = event.detail;
      document.querySelector("iframe").contentWindow.postMessage({
        channel: "openchamber.sdk", v: 1, type: "ready", payload: ready,
      }, "*");
    });
    addEventListener("message", async (event) => {
      if (event.source !== document.querySelector("iframe").contentWindow) return;
      const req = event.data;
      const reply = (msg) => event.source.postMessage({ channel: req.channel, v: req.v, ...msg }, "*");
      if (req.type === "hello") {
        reply({ type: "ready", payload: ready });
      } else if (req.type === "status-controls") {
        const box = document.getElementById("host-controls");
        box.replaceChildren(...req.payload.controls.map((control) => {
          const button = document.createElement("button");
          button.textContent = control.label;
          button.addEventListener("click", () => {
            event.source.postMessage({
              channel: req.channel, v: req.v, type: "status-control-event", payload: { id: control.id },
            }, "*");
          });
          return button;
        }));
        reply({ type: "result", id: req.id, ok: true });
      } else if (req.type === "toast") {
        window.lastToast = req.payload.message;
        reply({ type: "result", id: req.id, ok: true });
      } else if (req.type === "resize") {
        document.querySelector("iframe").style.height = req.payload.height + "px";
        reply({ type: "result", id: req.id, ok: true });
      } else if (req.type === "service-request") {
        const { path, method, body } = req.payload;
        const response = await fetch(path, { method, body });
        reply({ type: "result", id: req.id, ok: true, payload: {
          status: response.status, body: await response.text(),
        } });
      } else if (req.id) {
        reply({ type: "result", id: req.id, ok: true });
      }
    });
  </script>
  <iframe title="Quotas" src="/section" sandbox="allow-scripts" width="420" height="350"></iframe>`;

test("Refresh survives a project switch and provider collapse survives reopening", async ({ context }) => {
  const sectionBundle = execFileSync("bun", [
    "build", "src/section/main.ts", "--target", "browser", "--format", "iife",
  ], { encoding: "utf8", timeout: 5_000 });
  const dir = await mkdtemp(path.join(tmpdir(), "quota-collapse-"));
  let settings = new SettingsService(dir);
  let injectConcurrentEdit = true;
  let conflictObserved = false;

  try {
    await context.route(`${origin}/**`, async (route) => {
      const request = route.request();
      switch (new URL(request.url()).pathname) {
        case "/":
          return route.fulfill({ contentType: "text/html", body: hostPage });
        case "/section":
          return route.fulfill({
            contentType: "text/html",
            body: `<!doctype html><meta charset="utf-8"><style>${sectionCss}</style><div id="root"></div><script src="/section.js"></script>`,
          });
        case "/section.js":
          return route.fulfill({ contentType: "text/javascript", body: sectionBundle });
        case "/snapshot":
          return route.fulfill({ json: snapshot });
        case "/refresh":
          return route.fulfill({ status: 202, json: { accepted: true } });
        case "/settings":
          if (request.method() !== "PATCH") return route.fulfill({ json: settings.get() });
          if (injectConcurrentEdit) {
            injectConcurrentEdit = false;
            await settings.patch({ expectedRevision: settings.get().revision, changes: { cutoffPercent: 25 } });
          }
          const result = await settings.patch(request.postDataJSON());
          if (result.status === 409) conflictObserved = true;
          return route.fulfill({ status: result.status, json: result.status === 400 ? {} : result.envelope });
        default:
          return route.fulfill({ status: 404 });
      }
    });

    const open = async () => {
      const page = await context.newPage();
      await page.goto(origin);
      const quotas = page.frameLocator('iframe[title="Quotas"]');
      return {
        page,
        quotas,
        tavily: quotas.locator('button[data-provider="bridge-tavily"]'),
        openai: quotas.locator('button[data-provider="bridge-codex"]'),
      };
    };

    const first = await open();
    await expect(first.tavily).toHaveAttribute("aria-expanded", "true");
    const warning = first.page.locator("#host-controls button", { hasText: "⚠" });
    await expect(warning).toBeVisible();
    await expect(first.page.getByRole("button", { name: "↻" })).toHaveCount(0);
    expect(await first.page.locator("#host-controls button").allTextContents()).toEqual(["⚠"]);
    await expect(first.quotas.locator(".quota-section-warning")).toHaveCount(0);
    await warning.click();
    await expect.poll(() => first.page.evaluate(() => (window as { lastToast?: string }).lastToast))
      .toContain("A provider needs attention");

    await first.page.evaluate(() => window.dispatchEvent(new CustomEvent("project-switch", { detail: "/second" })));
    await expect(warning).toBeVisible();
    const refresh = first.page.getByRole("button", { name: "↻" });
    await expect(refresh).toHaveCount(0);
    await first.tavily.hover();
    await expect(refresh).toBeVisible();
    expect(await first.page.locator("#host-controls button").allTextContents()).toEqual(["⚠", "↻"]);
    await expect(first.quotas.locator('button[data-action="refresh"]')).toHaveCSS("opacity", "0");
    const refreshed = first.page.waitForResponse((response) =>
      response.url() === `${origin}/refresh` && response.request().method() === "POST");
    await refresh.click();
    await refreshed;

    const saved = first.page.waitForResponse((response) =>
      response.url() === `${origin}/settings` &&
      response.request().method() === "PATCH" && response.status() === 200);
    await first.tavily.click();
    await saved;
    expect(conflictObserved).toBe(true);
    await expect(first.tavily).toHaveAttribute("aria-expanded", "false");
    await expect(first.openai).toHaveAttribute("aria-expanded", "true");
    await first.page.close();

    settings = new SettingsService(dir);
    await settings.load();
    const reopened = await open();
    await expect(reopened.tavily).toHaveAttribute("aria-expanded", "false");
    await expect(reopened.openai).toHaveAttribute("aria-expanded", "true");
    expect(settings.get().selection.cutoffPercent).toBe(25);

    const expanded = reopened.page.waitForResponse((response) =>
      response.url() === `${origin}/settings` &&
      response.request().method() === "PATCH" && response.status() === 200);
    await reopened.tavily.click();
    await expanded;
    await reopened.page.close();

    settings = new SettingsService(dir);
    await settings.load();
    const last = await open();
    await expect(last.tavily).toHaveAttribute("aria-expanded", "true");
    await last.page.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a floating warning stays inside a short iframe without moving its provider row", async ({ context }) => {
  const sectionBundle = execFileSync("bun", [
    "build", "src/section/main.ts", "--target", "browser", "--format", "iife",
  ], { encoding: "utf8", timeout: 5_000 });
  const provider = {
    ...bridgeProviderFixture(3),
    fetchedAt: new Date(Date.now() - 9 * 60_000).toISOString(),
    error: { code: "provider_error", message: "Waiting for the next scheduled refresh." },
  };
  await context.route(`${origin}/**`, async (route) => {
    switch (new URL(route.request().url()).pathname) {
      case "/":
        return route.fulfill({ contentType: "text/html", body: hostPage.replace('width="420"', 'width="320"') });
      case "/section":
        return route.fulfill({
          contentType: "text/html",
          body: `<!doctype html><style>${sectionCss}</style><div id="root"></div><script src="/section.js"></script>`,
        });
      case "/section.js":
        return route.fulfill({ contentType: "text/javascript", body: sectionBundle });
      case "/snapshot":
        return route.fulfill({ json: { version: 1, generatedAt: new Date().toISOString(), providers: [provider] } });
      case "/settings":
        return route.fulfill({ json: {
          version: 1, revision: 0,
          selection: { ...DEFAULT_SELECTION, collapsedProviders: [provider.connectionId] },
        } });
      case "/refresh":
        return route.fulfill({ status: 202, json: { accepted: true } });
      default:
        return route.fulfill({ status: 404 });
    }
  });
  const page = await context.newPage();
  await page.goto(origin);
  const quotas = page.frameLocator('iframe[title="Quotas"]');
  const heading = quotas.locator(".quota-provider-heading");
  const warning = quotas.getByRole("button", { name: "OpenAI quota warning" });
  const details = quotas.getByRole("tooltip");
  await expect(warning).toBeVisible();
  await expect(details).toBeHidden();
  const headingBefore = await heading.boundingBox();
  await warning.hover();
  await expect(details).toBeVisible();
  await expect(details).toContainText("Last sampled 9m ago.");
  await expect.poll(() => details.evaluate((element) => element.getBoundingClientRect().bottom <= innerHeight)).toBe(true);
  expect(await heading.boundingBox()).toEqual(headingBefore);
  expect(await details.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.mouse.move(0, 0, { steps: 10 });
  await expect(details).toBeHidden();
  await warning.focus();
  await expect(details).toBeVisible();
  await expect.poll(() => details.evaluate((element) => element.getBoundingClientRect().bottom <= innerHeight)).toBe(true);
  expect(await heading.boundingBox()).toEqual(headingBefore);
  await warning.evaluate((element) => (element as HTMLElement).blur());
  await expect(details).toBeHidden();
  await page.close();
});
