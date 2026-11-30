import { describe, expect, test } from "bun:test";
import type { ProviderSnapshot } from "../../src/core/types.ts";
import { DEFAULT_SELECTION } from "../../src/core/types.ts";
import { renderEmpty, renderPanelWarning } from "../../src/section/view/empty.ts";
import { renderProvider } from "../../src/section/view/window.ts";
import { NOW } from "../fixtures/provider.ts";

describe("empty states", () => {
  test("no configured provider shows the setup hint", () => {
    const html = renderEmpty(false, false);
    expect(html).toContain("No provider data yet.");
    expect(html).toContain("extension service starts");
  });

  test("a selection that hides every quota shows the selection hint", () => {
    const html = renderEmpty(true, false);
    expect(html).toContain("All quotas are hidden.");
    expect(html).toContain("Quota settings");
  });

  test("no signed-in provider shows sign-in guidance instead of hidden selections", () => {
    const html = renderEmpty(true, false, false);
    expect(html).toContain("No signed-in providers.");
    expect(html).toContain("Sign in to a provider in OpenCode");
    expect(html).not.toContain("All quotas are hidden.");
  });

  test("the panel warning combines details in a single accessible tooltip", () => {
    const html = renderPanelWarning(["Open Quota settings for details.", "Restart OpenCode or OpenChamber."]);
    expect(html).toContain('aria-describedby="quota-warning-panel-details"');
    expect(html).toContain('role="tooltip">Open Quota settings for details.\nRestart OpenCode or OpenChamber.');
    expect(renderPanelWarning([])).toBe("");
  });

  test("a successful provider with no values shows its provider message", () => {
    const provider: ProviderSnapshot = {
      connectionId: "empty",
      kind: "openrouter",
      label: "Empty",
      state: "ok",
      windows: [],
      caps: [],
      balances: [],
      refreshing: false,
    };
    const html = renderProvider(provider, DEFAULT_SELECTION, NOW);
    expect(html).toContain("No quota windows reported.");
    expect(html).not.toContain("quota-error");
  });
});
