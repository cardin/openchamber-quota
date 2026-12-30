import type { SnapshotService } from "./snapshot.ts";
import type { SettingsService } from "./settings.ts";
import { validateSnapshot } from "./snapshot-schema.ts";
import { QUOTA_EVENTS } from "../core/events.ts";
import type { QuotaEventTopic } from "../core/events.ts";
import { isAllocationEpoch } from "../core/bridge.ts";

export type RouteRequest = {
  method: string;
  path: string;
  headers: Record<string, string | string[] | undefined>;
  body: string;
};

export type RouteResponse = {
  status: number;
  body: unknown;
};

export type RouteDeps = {
  snapshot: SnapshotService;
  settings: SettingsService;
  /** Existing UI-service bearer, injected by the host. */
  token: string;
  /** Separate bridge-only bearer from the protected descriptor. */
  bridgeToken?: string;
  /** Push a state change to open extension frames, when the host supports it. */
  onEvent?: (topic: QuotaEventTopic) => void;
};

const json = (status: number, body: unknown): RouteResponse => ({ status, body });

const error = (status: number, code: string, message: string, extra?: object): RouteResponse =>
  json(status, { error: { code, message, ...extra } });

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

const readBody = (body: string): Record<string, unknown> | null => {
  if (!body.trim()) return {};
  try {
    const parsed = JSON.parse(body) as unknown;
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
};

const REFRESH_FILTERS = new Set([
  "connectionId",
  "provider",
  "providerId",
  "providers",
  "kind",
  "connection",
  "requestedProviders",
]);

export const handleRequest = async (
  deps: RouteDeps,
  request: RouteRequest,
): Promise<RouteResponse> => {
  const url = new URL(request.path, "http://127.0.0.1");
  const method = request.method.toUpperCase();
  const authorization = request.headers.authorization;
  const bridgeRoute = url.pathname.startsWith("/bridge/");
  if (bridgeRoute) {
    if (!deps.bridgeToken || authorization !== `Bearer ${deps.bridgeToken}`) {
      return error(401, "unauthorized", "Missing or wrong bridge token.");
    }
  } else if (authorization !== `Bearer ${deps.token}`) {
    return error(401, "unauthorized", "Missing or wrong service token.");
  }

  if (method === "GET" && url.pathname === "/health") {
    return json(200, { ok: true, version: 1 });
  }
  if (method === "GET" && url.pathname === "/snapshot") {
    // The service can update provider state before the HTTP response is serialized.
    const snapshot = structuredClone(deps.snapshot.getSnapshot());
    if (!validateSnapshot(snapshot)) {
      return error(500, "provider_error", "Internal service error.");
    }
    return json(200, snapshot);
  }
  if (method === "POST" && url.pathname === "/refresh") {
    const body = readBody(request.body);
    if (body === null) return error(400, "bad_request", "Body must be JSON.");
    const filter = Object.keys(body).find((key) => REFRESH_FILTERS.has(key));
    if (filter || [...url.searchParams.keys()].some((key) => REFRESH_FILTERS.has(key))) {
      return error(400, "bad_request", "Refresh always covers all providers.");
    }
    if (Object.keys(body).length > 0 || url.search) {
      return error(400, "bad_request", "Refresh accepts no options.");
    }
    const accepted = await deps.snapshot.refreshAll();
    deps.onEvent?.(QUOTA_EVENTS.snapshot);
    return json(202, { accepted: true, ...accepted });
  }
  if (method === "GET" && url.pathname === "/settings") {
    return json(200, deps.settings.get());
  }
  if (method === "PATCH" && url.pathname === "/settings") {
    const body = readBody(request.body);
    if (body === null) return error(400, "bad_request", "Body must be JSON.");
    const result = await deps.settings.patch(body);
    if (result.status === 400) return error(400, "bad_request", result.message);
    if (result.status === 409) {
      return json(409, { error: { code: "conflict", message: "Settings changed." }, ...result.envelope });
    }
    deps.onEvent?.(QUOTA_EVENTS.settings);
    return json(200, result.envelope);
  }
  if (method === "GET" && url.pathname === "/bridge/state") {
    const version = url.search === "" ? 1 : url.search === "?version=2" ? 2 : url.search === "?version=3" ? 3 : null;
    if (version === null) return error(400, "bad_request", "Unsupported bridge state version.");
    return json(200, await deps.snapshot.bridgeState(version));
  }
  if (method === "POST" && (url.pathname === "/bridge/azure-scope" || url.pathname === "/bridge/allocation-scope")) {
    const body = readBody(request.body);
    if (url.search || !body || Object.keys(body).length !== 2 ||
        !isAllocationEpoch(body.previous) || !isAllocationEpoch(body.epoch)) {
      return error(400, "bad_request", "Invalid Azure scope change.");
    }
    const result = await deps.snapshot.updateAllocationEpoch(body.previous, body.epoch);
    if (result === "conflict") return error(409, "conflict", "Azure scope configuration changed.");
    if (result === "changed") deps.onEvent?.(QUOTA_EVENTS.snapshot);
    return json(200, { accepted: true });
  }
  if (method === "POST" && url.pathname === "/bridge/snapshot") {
    const body = readBody(request.body);
    if (body === null) return error(400, "bad_request", "Body must be JSON.");
    const revisionBefore = deps.settings.get().revision;
    const result = await deps.snapshot.acceptBridgeInput(body);
    if (!result.ok) return error(result.status, result.status === 409 ? "conflict" : "bad_request", result.message);
    deps.onEvent?.(QUOTA_EVENTS.snapshot);
    if (deps.settings.get().revision !== revisionBefore) deps.onEvent?.(QUOTA_EVENTS.settings);
    return json(200, { accepted: true, requestId: result.requestId });
  }
  return error(404, "not_found", "Unknown route.");
};
