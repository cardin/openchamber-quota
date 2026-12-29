/** Service-to-frame topics; frames read the current state back from the service. */
export const QUOTA_EVENTS = {
  snapshot: "snapshot",
  settings: "settings",
} as const;

export type QuotaEventTopic = (typeof QUOTA_EVENTS)[keyof typeof QUOTA_EVENTS];

export const isQuotaEventTopic = (value: unknown): value is QuotaEventTopic =>
  value === QUOTA_EVENTS.snapshot || value === QUOTA_EVENTS.settings;
