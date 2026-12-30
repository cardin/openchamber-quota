import type {
  AdapterConnection,
  Balance,
  Cap,
  ProviderKind,
  QuotaWindow,
} from "../core/types.ts";
import type { HttpOptions, HttpResult } from "../core/http-error.ts";

export type AdapterContext = {
  now: () => number;
  requestJson: (url: string, options: HttpOptions) => Promise<HttpResult>;
  dataDir: string;
  /** Shared cycle budget: sequential fallback calls must not restart it. */
  deadlineAt?: number;
  signal?: AbortSignal;
};

export type AdapterResult = {
  windows: QuotaWindow[];
  caps: Cap[];
  balances: Balance[];
  note?: string;
};

export type Adapter = {
  kind: ProviderKind;
  minIntervalMs: number;
  fetch: (connection: AdapterConnection, context: AdapterContext) => Promise<AdapterResult>;
};

export const emptyResult = (): AdapterResult => ({ windows: [], caps: [], balances: [] });
