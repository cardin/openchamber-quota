import { AZURE_OBSERVATION, AZURE_OBSERVED_METERS } from "../core/bridge.ts";
import type { ProviderSnapshot, QuotaWindow } from "../core/types.ts";
import { okEntry } from "./fetch.ts";

type AzureCall = {
  kind: string;
  model: { providerID: string };
};

export type AzureResponseEvent = AzureCall & {
  request?: Pick<Request, "url">;
  response: Pick<Response, "headers" | "status" | "url">;
};

type AzureEvents = {
  "http.request": AzureCall & { request: Pick<Request, "url"> };
  "http.response": AzureResponseEvent;
};

export type AzureSessionHooks = {
  hook<K extends keyof AzureEvents>(
    name: K,
    callback: (event: AzureEvents[K]) => void,
    options: { providerID: "azure" },
  ): Promise<unknown>;
};

export type ObservedAzureQuota = { sequence: number; sample: ProviderSnapshot };
let sequence = 0;

export const observeAzure = async (
  session: AzureSessionHooks,
  receive: (observation: ObservedAzureQuota) => void,
  now = Date.now,
): Promise<void> => {
  // Native OpenCode forwards the per-call model object to both events, but
  // may pass a replacement Request from a later hook. Store no IDs or headers.
  const requests = new WeakMap<AzureCall["model"], { order: number; pending: number }>();
  let newest = 0;
  await session.hook("http.request", (event) => {
    if (event.kind === "primary" && event.model.providerID === "azure") {
      const previous = requests.get(event.model);
      if (previous) previous.pending++;
      else requests.set(event.model, { order: ++sequence, pending: 1 });
    }
  }, { providerID: "azure" });
  await session.hook("http.response", (event) => {
    if (event.kind !== "primary" || event.model.providerID !== "azure") return;
    const tracked = requests.get(event.model);
    if (!tracked) return;
    if (--tracked.pending === 0) requests.delete(event.model);
    else {
      // Do not misattribute a response if a host reuses one object for two
      // overlapping calls. Discard both until that object has drained.
      tracked.order = 0;
      return;
    }
    const order = tracked.order;
    if (order <= newest) return;
    const sample = azureObservation(event, now());
    if (!sample) return;
    newest = order;
    receive({ sequence: order, sample });
  }, { providerID: "azure" });
};

const isAzureEndpoint = (value: string): boolean => {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.port && !url.username && !url.password &&
      /^[a-z0-9-]+\.(?:openai|services\.ai|cognitiveservices)\.azure\.com$/.test(url.hostname);
  } catch {
    return false;
  }
};

const count = (value: string | null): number | undefined => {
  if (!value || !/^\d+$/.test(value)) return undefined;
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : undefined;
};

const resetAt = (value: string | null, now: number): string | undefined => {
  const qualified = /^(\d+(?:\.\d+)?)(ms|s)$/.exec(value ?? "");
  if (!qualified) return undefined;
  const milliseconds = Number(qualified[1]) * (qualified[2] === "s" ? 1000 : 1);
  // A deployment rate-limit sample with an extreme delay is not a usable reset.
  if (!Number.isFinite(milliseconds) || milliseconds > 60 * 60_000) return undefined;
  return new Date(now + milliseconds).toISOString();
};

export const azureObservation = (event: AzureResponseEvent, now: number): ProviderSnapshot | undefined => {
  const { headers, status, url } = event.response;
  // The V2 native client wraps the response stream in a Response with an
  // empty URL. Its original Request is available on the same hook event.
  const requestUrl = event.request?.url || url;
  if (event.kind !== "primary" || event.model.providerID !== "azure" ||
      !isAzureEndpoint(requestUrl) || (url && !isAzureEndpoint(url))) {
    return undefined;
  }
  if (!((status >= 200 && status < 300) || status === 429)) return undefined;

  const windows: QuotaWindow[] = [];
  for (const unit of AZURE_OBSERVED_METERS) {
    const limit = count(headers.get(`x-ratelimit-limit-${unit}`));
    const remaining = count(headers.get(`x-ratelimit-remaining-${unit}`));
    if (limit === undefined || limit === 0 || remaining === undefined || remaining > limit) continue;
    const reset = resetAt(headers.get(`x-ratelimit-reset-${unit}`), now);
    windows.push({
      id: unit,
      label: unit === "tokens" ? "Tokens" : "Requests",
      remainingPercent: remaining / limit * 100,
      used: { value: limit - remaining, unit },
      limit: { value: limit, unit },
      ...(reset ? { resetAt: reset } : {}),
    });
  }
  if (windows.length) return okEntry(AZURE_OBSERVATION, { windows, caps: [], balances: [] }, now);
};
