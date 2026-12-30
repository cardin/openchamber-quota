import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { promisify } from "node:util";
import { effectiveTimeout, HttpError } from "../core/http-error.ts";
import type { Cap } from "../core/types.ts";
import { asRecord } from "./parse.ts";
import type { AdapterContext, AdapterResult } from "./types.ts";
import { emptyResult } from "./types.ts";

const ARM_ORIGIN = "https://management.azure.com";
const API_VERSION = "2025-06-01";
const PAGE_MAX_BYTES = 512 * 1024;
const MAX_PAGES = 8;
const MAX_METERS = 8;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const REGION = /^[a-z][a-z0-9]{0,31}$/;
const METER = /^(?:OpenAI|AIServices)\.[A-Za-z0-9][A-Za-z0-9._-]{0,68}$/;

export type AllocationScope = { subscriptionId: string; region: string; meters: string[] };

export type AllocationScopeResult =
  | { kind: "disabled" }
  | { kind: "invalid"; error: HttpError }
  | { kind: "ready"; scope: AllocationScope };

export type AllocationResolutionOptions = {
  env?: NodeJS.ProcessEnv;
  run?: RunAz;
  platform?: NodeJS.Platform;
  now?: () => number;
  signal?: AbortSignal;
  deadlineAt?: number;
};

const ALLOCATION_GUIDANCE =
  "Azure allocation needs a subscription ID, region slug, and 1–8 distinct model/SKU meter names. See the README.";

export const effectiveAllocationFields = (
  options?: Record<string, unknown>,
  env: NodeJS.ProcessEnv = process.env,
): { subscriptionId: string; region: string; rawMeters: string } => {
  const text = (value: unknown): string => typeof value === "string" ? value.trim() : "";
  const pick = (optionKey: string, envKey: string): string =>
    text(options?.[optionKey]) || text(env?.[envKey]);
  return {
    subscriptionId: pick("azureQuotaSubscription", "AZURE_QUOTA_SUBSCRIPTION"),
    region: pick("azureQuotaRegion", "AZURE_QUOTA_REGION"),
    rawMeters: pick("azureQuotaMeters", "AZURE_QUOTA_METERS"),
  };
};

const allocationMeters = (rawMeters: string): string[] =>
  rawMeters.split(",").map((meter) => meter.trim());

const validAllocationMeters = (meters: string[]): boolean =>
  meters.length > 0 && meters.length <= MAX_METERS &&
  meters.every((meter) => METER.test(meter)) && new Set(meters).size === meters.length;

// This fingerprint stays in the private plugin state. Only a random epoch
// is sent over the bridge.
export const allocationScopeFingerprint = ({ subscriptionId, region, meters }: AllocationScope): string =>
  createHash("sha256").update(JSON.stringify([
    subscriptionId.toLowerCase(), region, [...meters].sort(),
  ])).digest("hex");

export const allocationScope = (
  options?: Record<string, unknown>,
  env: NodeJS.ProcessEnv = process.env,
): AllocationScope | undefined => {
  const fields = effectiveAllocationFields(options, env);
  if (!fields.subscriptionId && !fields.region && !fields.rawMeters) return undefined;
  const meters = allocationMeters(fields.rawMeters);
  if (!UUID.test(fields.subscriptionId) || !REGION.test(fields.region) ||
      !validAllocationMeters(meters)) {
    throw new HttpError("bad_response", ALLOCATION_GUIDANCE);
  }
  return { subscriptionId: fields.subscriptionId, region: fields.region, meters };
};

const call = promisify(execFile);
export type RunAz = (
  command: string,
  args: string[],
  options: { timeout: number; signal?: AbortSignal },
) => Promise<string>;
const runAz: RunAz = async (command, args, options) => {
  const { stdout } = await call(command, args, {
    ...options, windowsHide: true, maxBuffer: 32 * 1024, encoding: "utf8",
  });
  return stdout;
};

export const getDefaultAzureSubscription = async (
  context: { now: () => number; signal?: AbortSignal; deadlineAt?: number },
  run: RunAz = runAz,
  platform: NodeJS.Platform = process.platform,
): Promise<string> => {
  const timeout = Math.floor(effectiveTimeout({ timeoutMs: 8_000, deadlineAt: context.deadlineAt }, context.now()));
  if (timeout <= 0 || context.signal?.aborted) {
    throw new HttpError("timeout", "Azure CLI sign-in check timed out.");
  }
  const args = ["account", "show", "--query", "id", "--output", "tsv", "--only-show-errors"];
  const windows = platform === "win32";
  let output: string;
  try {
    output = await run(windows ? "cmd.exe" : "az",
      windows ? ["/d", "/s", "/c", "az", ...args] : args, { timeout, signal: context.signal });
  } catch (error) {
    const details = asRecord(error);
    const stderr = typeof details?.stderr === "string" ? details.stderr : "";
    if (context.signal?.aborted || details?.killed === true || details?.code === "ABORT_ERR") {
      throw new HttpError("timeout", "Azure CLI sign-in check timed out.");
    }
    if (details?.code === "ENOENT" || (windows && /'az' is not recognized/i.test(stderr))) {
      throw new HttpError("auth", "Install Azure CLI on the OpenCode server, then run az login.");
    }
    if (/please run ['"]?az login|AADSTS|interaction_required|no accounts? (?:were )?found|no subscriptions? (?:was |were )?found/i.test(stderr)) {
      throw new HttpError("auth",
        "Run az login and select a default Azure subscription on the OpenCode server, then reload the plugin.");
    }
    throw new HttpError("provider_error",
      "Azure CLI could not read the default subscription. Check az login and retry.");
  }
  const subscriptionId = output.trim();
  if (!UUID.test(subscriptionId)) {
    throw new HttpError("auth",
      "Azure CLI returned no usable default subscription ID. Run az login or set an Azure quota subscription.");
  }
  return subscriptionId;
};

export const resolveAllocationScope = async (
  options?: Record<string, unknown>,
  resolution: AllocationResolutionOptions = {},
): Promise<AllocationScopeResult> => {
  const fields = effectiveAllocationFields(options, resolution.env ?? process.env);
  if (!fields.subscriptionId && !fields.region && !fields.rawMeters) return { kind: "disabled" };
  if (!fields.region || !fields.rawMeters) {
    return { kind: "invalid", error: new HttpError("bad_response", ALLOCATION_GUIDANCE) };
  }
  const meters = allocationMeters(fields.rawMeters);
  if (!REGION.test(fields.region) || !validAllocationMeters(meters)) {
    return { kind: "invalid", error: new HttpError("bad_response", ALLOCATION_GUIDANCE) };
  }
  let subscriptionId = fields.subscriptionId;
  if (!subscriptionId) {
    try {
      subscriptionId = await getDefaultAzureSubscription(
        { now: resolution.now ?? Date.now, signal: resolution.signal, deadlineAt: resolution.deadlineAt },
        resolution.run ?? runAz,
        resolution.platform ?? process.platform,
      );
    } catch (error) {
      return {
        kind: "invalid",
        error: error instanceof HttpError
          ? error
          : new HttpError("provider_error", "Azure CLI could not read the default subscription. Check az login and retry."),
      };
    }
  }
  if (!UUID.test(subscriptionId)) {
    return { kind: "invalid", error: new HttpError("bad_response", ALLOCATION_GUIDANCE) };
  }
  return { kind: "ready", scope: { subscriptionId, region: fields.region, meters } };
};

type GetArmToken = (scope: AllocationScope, context: AdapterContext) => Promise<string>;

export const getAzureArmToken = async (
  scope: AllocationScope,
  context: AdapterContext,
  run: RunAz = runAz,
  platform = process.platform,
): Promise<string> => {
  const timeout = Math.floor(effectiveTimeout({ ...context, timeoutMs: 8_000 }, context.now()));
  if (timeout <= 0 || context.signal?.aborted) throw new HttpError("timeout", "Azure CLI sign-in check timed out.");
  if (!UUID.test(scope.subscriptionId)) throw new HttpError("bad_response", "Azure allocation needs a subscription ID.");
  const args = [
    "account", "get-access-token", "--subscription", scope.subscriptionId,
    "--resource", `${ARM_ORIGIN}/`, "--query", "accessToken", "--output", "tsv", "--only-show-errors",
  ];
  // On Windows the Azure CLI entry point is commonly az.cmd. The only
  // variable argument going through cmd.exe is the validated subscription UUID.
  const windows = platform === "win32";
  let output: string;
  try {
    output = await run(windows ? "cmd.exe" : "az",
      windows ? ["/d", "/s", "/c", "az", ...args] : args, { timeout, signal: context.signal });
  } catch (error) {
    const details = asRecord(error);
    const stderr = typeof details?.stderr === "string" ? details.stderr : "";
    if (context.signal?.aborted || details?.killed === true || details?.code === "ABORT_ERR") {
      throw new HttpError("timeout", "Azure CLI sign-in check timed out.");
    }
    if (details?.code === "ENOENT" || (windows && /'az' is not recognized/i.test(stderr))) {
      throw new HttpError("auth", "Install Azure CLI on the OpenCode server, then run az login.");
    }
    if (/please run ['"]?az login|AADSTS|interaction_required|no accounts? (?:were )?found/i.test(stderr)) {
      throw new HttpError("auth", "Run az login for the intended Azure tenant on the OpenCode server, then refresh.");
    }
    if (/subscription[\s\S]{0,200}(?:doesn.t exist|not found|does not exist|not recognized)/i.test(stderr)) {
      throw new HttpError("auth", "Check the Azure subscription ID and sign in to its tenant with az login.");
    }
    throw new HttpError("provider_error", "Azure CLI could not obtain an Azure management token. Check az login and retry.");
  }
  const token = output.trim();
  if (!/^[A-Za-z0-9._~+/-]+=*$/.test(token)) {
    throw new HttpError("auth", "Azure CLI returned no usable management token. Run az login, then refresh.");
  }
  return token;
};

const rethrowArmError = (error: unknown): never => {
  if (error instanceof HttpError) {
    if (error.status === 401) {
      throw new HttpError("auth", "Azure did not accept the management token. Run az login for the subscription's tenant.");
    }
    if (error.status === 403) {
      throw new HttpError("auth",
        "Azure denied the regional usage read. Ask an administrator for Cognitive Services Usages Reader at subscription scope; verify the tenant and subscription.");
    }
    if (error.status === 404 || error.status === 400) {
      throw new HttpError("provider_error", "Azure could not read regional usage. Verify the public-cloud subscription and region.");
    }
  }
  throw error;
};

const capFor = (entry: Record<string, unknown>, meter: string): Cap => {
  const used = entry.currentValue;
  const limit = entry.limit;
  if (entry.unit !== "Count" || typeof used !== "number" || !Number.isSafeInteger(used) || used < 0 ||
      typeof limit !== "number" || !Number.isSafeInteger(limit) || limit <= 0) {
    throw new HttpError("bad_response", "A selected Azure allocation meter has no usable amount or limit.");
  }
  const label = meter.length > 40 ? `${meter.slice(0, 39)}…` : meter;
  return { id: meter, label, used, limit, unit: "quota units" };
};

export const fetchAzureAllocation = async (
  scope: AllocationScope,
  context: AdapterContext,
  getToken: GetArmToken = getAzureArmToken,
): Promise<AdapterResult> => {
  const token = await getToken(scope, context);
  const path = `/subscriptions/${scope.subscriptionId}/providers/Microsoft.CognitiveServices/locations/${scope.region}/usages`;
  let target = new URL(`${ARM_ORIGIN}${path}?api-version=${API_VERSION}`);
  const seen = new Set<string>();
  const caps = new Map<string, Cap>();
  const selected = new Set(scope.meters);
  for (let page = 0; page < MAX_PAGES; page++) {
    const canonical = target.href;
    if (target.origin !== ARM_ORIGIN || target.username || target.password || target.hash ||
        target.pathname.toLowerCase() !== path.toLowerCase() ||
        target.searchParams.getAll("api-version").length !== 1 ||
        target.searchParams.get("api-version") !== API_VERSION || seen.has(canonical)) {
      throw new HttpError("bad_response", "Azure returned an invalid regional usage continuation.");
    }
    seen.add(canonical);
    const response = await context.requestJson(canonical, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      deadlineAt: context.deadlineAt, signal: context.signal, maxBytes: PAGE_MAX_BYTES,
    }).catch(rethrowArmError);
    const body = asRecord(response.body);
    if (!body || !Array.isArray(body.value)) {
      throw new HttpError("bad_response", "Azure returned invalid regional usage data.");
    }
    for (const value of body.value) {
      const entry = asRecord(value);
      const meter = asRecord(entry?.name)?.value;
      if (!entry || typeof meter !== "string" || !selected.has(meter)) continue;
      if (caps.has(meter)) throw new HttpError("bad_response", "Azure returned a duplicate selected allocation meter.");
      caps.set(meter, capFor(entry, meter));
    }
    if (body.nextLink === undefined || body.nextLink === null || body.nextLink === "") {
      if (caps.size !== selected.size) {
        throw new HttpError("bad_response", "A selected Azure allocation meter was not found. Check the region and exact meter names.");
      }
      return { ...emptyResult(), caps: scope.meters.map((meter) => caps.get(meter)!) };
    }
    if (typeof body.nextLink !== "string" || body.nextLink.length > 8192) {
      throw new HttpError("bad_response", "Azure returned an invalid regional usage continuation.");
    }
    try {
      target = new URL(body.nextLink);
    } catch {
      throw new HttpError("bad_response", "Azure returned an invalid regional usage continuation.");
    }
  }
  throw new HttpError("bad_response", "Azure returned too many regional usage pages. Try again later.");
};
