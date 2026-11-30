import { escapeAttr, escapeHtml } from "./html.ts";

export const renderWarning = (id: string, label: string, details: string): string => {
  const triggerId = escapeAttr(`quota-warning-${id.replace(/[%\s]/g, encodeURIComponent)}`);
  const tooltipId = `${triggerId}-details`;
  return `<button type="button" class="quota-warning-trigger" id="${triggerId}" aria-label="${escapeAttr(label)}" aria-describedby="${tooltipId}">
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M10.3 4.9 2.7 18a1.6 1.6 0 0 0 1.4 2.4h15.8a1.6 1.6 0 0 0 1.4-2.4L13.7 4.9a2 2 0 0 0-3.4 0Z"/>
      <path d="M12 9v4m0 3h.01"/>
    </svg>
  </button><span class="quota-warning-tooltip" id="${tooltipId}" role="tooltip">${escapeHtml(details)}</span>`;
};
