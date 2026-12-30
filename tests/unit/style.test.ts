import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../../src/section/style.css", import.meta.url), "utf8");

describe("panel style contract", () => {
  test("warning and danger bars use their own colors", () => {
    expect(css).toContain("--oc-warning");
    expect(css).toContain("--oc-error");
    expect(css).toMatch(/state-warning \.quota-fill \{[^}]*background-color/);
    expect(css).toMatch(/state-danger \.quota-fill \{[^}]*background-color/);
    expect(css).not.toMatch(/state-warning \.quota-fill \{[^}]*background-image/);
    expect(css).not.toMatch(/state-danger \.quota-fill \{[^}]*background-image/);
  });

  test("provider marks use the 10px panel size and share the header hitbox", () => {
    expect(css).toMatch(/quota-provider-icon \{[^}]*width: 10px;[^}]*height: 10px;/);
    expect(css).toMatch(/quota-provider-icon \{[^}]*left: 0;/);
    expect(css).toMatch(/quota-provider-toggle \{[^}]*margin-left: -20px;[^}]*padding: 0 0 0 20px;/);
    expect(css).toMatch(/quota-provider-toggle \{[^}]*width: calc\(100% \+ 20px\)/);
  });

  test("hovering the provider name swaps the logo for the collapse chevron", () => {
    expect(css).toMatch(/quota-provider-toggle:hover \.quota-provider-logo[^{]*\{[^}]*display: none/);
    expect(css).toMatch(/quota-provider-toggle:hover \.quota-provider-chevron[^{]*\{[^}]*display: inline-flex/);
    expect(css).toMatch(/quota-provider-toggle\[aria-expanded="false"\] \.quota-provider-chevron \{[^}]*transform: rotate\(-90deg\)/);
    expect(css).toMatch(/quota-provider-summary \{[^}]*margin-left: auto/);
  });

  test("the section frame stays transparent so the host panel surface shows through", () => {
    expect(css).toMatch(/body \{[^}]*background: transparent;/);
    expect(css).not.toMatch(/body \{[^}]*background:\s*var\(--oc-bg/);
  });

  test("refreshing uses an inline animated glyph", () => {
    expect(css).toMatch(/quota-provider-refresh \{[^}]*display: inline-flex/);
    expect(css).toMatch(/quota-spinner \{[^}]*animation: quota-spin/);
    expect(css).toContain("@keyframes quota-spin");
  });

  test("warning details float outside the grid instead of inserting a row", () => {
    expect(css).toMatch(/\.quota-warning-tooltip \{[^}]*position: absolute;/);
    expect(css).toMatch(/\.quota-warning-tooltip \{[^}]*top: 100%;[^}]*right: 0;/);
    expect(css).toMatch(/\.quota-warning-tooltip \{[^}]*max-width: min\(100%, 30em\);/);
    expect(css).toMatch(/\.quota-provider-heading \{[^}]*position: relative;/);
    expect(css).toContain(".quota-warning-trigger:is(:hover, :focus) + .quota-warning-tooltip");
  });

  test("window rows keep a flexible bar column and wrap the trailing reset before overlap", () => {
    expect(css).toMatch(/\.quota-window-rows \.quota-row-window \{[^}]*display: flex;[^}]*flex-wrap: wrap;/);
    expect(css).toMatch(/\.quota-window-rows \.quota-row-window > \.quota-bar \{[^}]*flex: 1 1 40px;[^}]*min-width: 40px;/);
    expect(css).toMatch(/\.quota-window-rows \.quota-row-window > \.quota-label \{[^}]*flex: 0 0 auto;/);
    expect(css).toMatch(/\.quota-window-rows \.quota-row-window > \.quota-reset \{[^}]*margin-left: auto;/);
    expect(css).toMatch(/\.quota-value-current \{[^}]*color: var\(--oc-fg, inherit\);/);
    expect(css).toMatch(/\.quota-value-limit[^{]*\{[^}]*color: var\(--oc-muted, inherit\);/);
    expect(css).toMatch(/\.quota-row-line \.quota-value \{[^}]*font-variant-numeric: tabular-nums;/);
  });

  test("provider note info triggers have a 24px hit target and an accessible tooltip", () => {
    expect(css).toMatch(/\.quota-info-trigger \{[^}]*width: 24px;[^}]*height: 24px;[^}]*min-width: 24px;[^}]*min-height: 24px;/);
    expect(css).toMatch(/\.quota-info-tooltip \{[^}]*position: absolute;[^}]*top: 100%;[^}]*right: 0;/);
    expect(css).toContain(".quota-info-trigger:not([data-dismissed=\"true\"]):hover + .quota-info-tooltip");
    expect(css).toContain(".quota-info-trigger:not([data-dismissed=\"true\"]):focus-visible + .quota-info-tooltip");
    expect(css).toContain(".quota-info-trigger[data-open=\"true\"] + .quota-info-tooltip");
    expect(css).toContain(".quota-info-trigger[data-dismissed=\"true\"] + .quota-info-tooltip { display: none; }");
  });

  test("the panel refresh fallback stays hidden until hover or keyboard focus", () => {
    expect(css).toMatch(/quota-icon-button \{[^}]*opacity: 0;[^}]*pointer-events: none/);
    expect(css).toMatch(/#root:not\(\.header-refresh\):hover \.quota-icon-button,[\s\S]*quota-icon-button:focus-visible \{[^}]*opacity: 1;[^}]*pointer-events: auto/);
    expect(css).toMatch(/@media \(hover: none\) \{\s*#root:not\(\.header-refresh\) \.quota-icon-button \{ opacity: 1; pointer-events: auto; \}/);
  });
});
