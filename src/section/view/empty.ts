export const renderEmpty = (
  hasProviders: boolean,
  hasVisible: boolean,
  hasConfigured = true,
): string => {
  if (!hasProviders) {
    return `<div class="quota-empty" role="status">
      <strong>No provider data yet.</strong>
      <p>Readings appear after the extension service starts.</p>
    </div>`;
  }
  if (!hasConfigured) {
    return `<div class="quota-empty" role="status">
      <strong>No signed-in providers.</strong>
      <p>Sign in to a provider in OpenCode, then refresh.</p>
    </div>`;
  }
  if (!hasVisible) {
    return `<div class="quota-empty" role="status">
      <strong>All quotas are hidden.</strong>
      <p>Adjust the selection in <strong>Quota settings</strong> (sidebar → Pages).</p>
    </div>`;
  }
  return "";
};

export const renderPanelWarning = (details: string[]): string =>
  details.length
    ? `<div class="quota-section-warning">${renderWarning("panel", "Quotas warning", details.join("\n"))}</div>`
    : "";
import { renderWarning } from "./warning.ts";
