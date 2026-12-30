import type { QuotaErrorCode } from "./types.ts";

export class HttpError extends Error {
  readonly code: QuotaErrorCode;
  readonly status?: number;
  readonly retryAt?: string;

  constructor(code: QuotaErrorCode, message: string, status?: number, retryAt?: string) {
    super(message);
    this.name = "HttpError";
    this.code = code;
    this.status = status;
    this.retryAt = retryAt;
  }
}

export type HttpOptions = {
  method?: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
  deadlineAt?: number;
  signal?: AbortSignal;
  body?: string;
  maxBytes?: number;
};

export type HttpResult = { status: number; body: unknown; contentType?: string };

export const parseRetryAt = (
  value: string | string[] | undefined,
  now: number,
): string | undefined => {
  if (!value) return undefined;
  const raw = (Array.isArray(value) ? value[0] : value)?.trim();
  if (!raw) return undefined;
  const seconds = Number(raw);
  if (Number.isFinite(seconds)) {
    const date = new Date(now + seconds * 1000);
    return Number.isFinite(date.getTime()) ? date.toISOString() : undefined;
  }
  const date = Date.parse(raw);
  if (!Number.isFinite(date)) return undefined;
  const parsed = new Date(date);
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : undefined;
};

/** Standard Retry-After, all four Azure Cost Management limits, and Consumption. */
export const RETRY_AFTER_HEADERS = [
  "retry-after",
  "x-ms-ratelimit-microsoft.costmanagement-qpu-retry-after",
  "x-ms-ratelimit-microsoft.costmanagement-clienttype-retry-after",
  "x-ms-ratelimit-microsoft.costmanagement-entity-retry-after",
  "x-ms-ratelimit-microsoft.costmanagement-tenant-retry-after",
  "x-ms-ratelimit-microsoft.consumption-retry-after",
] as const;

/**
 * Parse every supported throttle header (seconds or HTTP-date) and honor the
 * latest valid value. Header values are never included in errors or logs.
 */
export const parseRetryHeader = (
  get: (name: string) => string | string[] | undefined,
  now: number,
): string | undefined => {
  let latest: number | undefined;
  for (const name of RETRY_AFTER_HEADERS) {
    const parsed = parseRetryAt(get(name), now);
    if (!parsed) continue;
    const at = Date.parse(parsed);
    if (!Number.isFinite(at)) continue;
    if (latest === undefined || at > latest) latest = at;
  }
  return latest === undefined ? undefined : new Date(latest).toISOString();
};

/**
 * The effective per-call timeout never exceeds the remaining operation budget.
 * A missing deadline falls back to the caller's own timeout.
 */
export const effectiveTimeout = (
  options: Pick<HttpOptions, "timeoutMs" | "deadlineAt">,
  now: number,
  fallbackMs = 10_000,
): number => {
  const own = options.timeoutMs ?? fallbackMs;
  if (options.deadlineAt === undefined) return own;
  return Math.max(0, Math.min(own, options.deadlineAt - now));
};
