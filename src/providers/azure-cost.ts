import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { promisify } from "node:util";
import { effectiveTimeout, HttpError } from "../core/http-error.ts";
import { asRecord, asString } from "./parse.ts";
import type { AdapterContext, AdapterResult } from "./types.ts";

const ARM_ORIGIN = "https://management.azure.com";
const COST_API_VERSION = "2026-06-01";
const BUDGETS_API_VERSION = "2023-05-01";
const MAX_PAGES = 8;
const MAX_BYTES = 512 * 1024;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** Stable app identity sent as ClientType so Azure does not use its shared empty-ClientType pool. */
export const AZURE_CLIENT_TYPE = "openchamber-quota";
export const COST_NOTE =
  "Azure cost data can lag by 12–24 hours. Recent spending may be missing.";

export type AzureCostScope = { subscriptionId: string };

export type AzureCostScopeResult =
  | { kind: "unconfigured" }
  | { kind: "invalid"; error: HttpError }
  | { kind: "ready"; scope: AzureCostScope };

export type AzureCostResolutionOptions = {
  run?: RunAz;
  platform?: NodeJS.Platform;
  now?: () => number;
  signal?: AbortSignal;
  deadlineAt?: number;
};

export const azureCostFingerprint = (subscriptionId: string): string =>
  createHash("sha256").update(subscriptionId.toLowerCase()).digest("hex");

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

const cliFailure = (details: Record<string, unknown> | null, windows: boolean, kind: "account" | "token"): never => {
  const stderr = typeof details?.stderr === "string" ? details.stderr : "";
  if (details?.killed === true || details?.code === "ABORT_ERR") {
    throw new HttpError("timeout", "Azure CLI sign-in check timed out.");
  }
  if (details?.code === "ENOENT" || (windows && /'az' is not recognized/i.test(stderr))) {
    throw new HttpError(kind === "account" ? "not_configured" : "auth",
      "Install Azure CLI on the OpenCode server, then run az login.");
  }
  const signedOut = /please run ['"]?az login|no accounts? (?:(?:was|were) )?found/i.test(stderr);
  const authFailure = /AADSTS|interaction_required|no subscriptions? (?:was |were )?found/i.test(stderr);
  if (signedOut || authFailure) {
    if (kind === "account" && signedOut && !authFailure) {
      throw new HttpError("not_configured", "Azure CLI has no signed-in account.");
    }
    throw new HttpError("auth",
      kind === "account"
        ? "Run az login and select a default Azure subscription on the OpenCode server, then reload the plugin."
        : "Run az login for the intended Azure tenant on the OpenCode server, then refresh.");
  }
  throw new HttpError("provider_error",
    kind === "account"
      ? "Azure CLI could not read the default subscription. Check az login and retry."
      : "Azure CLI could not obtain an Azure management token. Check az login and retry.");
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
    if (context.signal?.aborted) throw new HttpError("timeout", "Azure CLI sign-in check timed out.");
    return cliFailure(asRecord(error), windows, "account");
  }
  const subscriptionId = output.trim();
  if (!UUID.test(subscriptionId)) {
    throw new HttpError("auth",
      "Azure CLI returned no usable default subscription ID. Run az login, then reload the plugin.");
  }
  return subscriptionId;
};

export const resolveAzureCostScope = async (
  resolution: AzureCostResolutionOptions = {},
): Promise<AzureCostScopeResult> => {
  try {
    const subscriptionId = await getDefaultAzureSubscription(
      { now: resolution.now ?? Date.now, signal: resolution.signal, deadlineAt: resolution.deadlineAt },
      resolution.run ?? runAz,
      resolution.platform ?? process.platform,
    );
    return { kind: "ready", scope: { subscriptionId } };
  } catch (error) {
    if (error instanceof HttpError && error.code === "not_configured") {
      return { kind: "unconfigured" };
    }
    return {
      kind: "invalid",
      error: error instanceof HttpError
        ? error
        : new HttpError("provider_error", "Azure CLI could not read the default subscription. Check az login and retry."),
    };
  }
};

export const getAzureArmToken = async (
  scope: AzureCostScope,
  context: AdapterContext,
  run: RunAz = runAz,
  platform: NodeJS.Platform = process.platform,
): Promise<string> => {
  const timeout = Math.floor(effectiveTimeout({ ...context, timeoutMs: 8_000 }, context.now()));
  if (timeout <= 0 || context.signal?.aborted) {
    throw new HttpError("timeout", "Azure CLI sign-in check timed out.");
  }
  if (!UUID.test(scope.subscriptionId)) {
    throw new HttpError("bad_response", "Azure cost needs a valid subscription.");
  }
  const args = [
    "account", "get-access-token", "--subscription", scope.subscriptionId,
    "--resource", `${ARM_ORIGIN}/`, "--query", "accessToken", "--output", "tsv", "--only-show-errors",
  ];
  const windows = platform === "win32";
  let output: string;
  try {
    output = await run(windows ? "cmd.exe" : "az",
      windows ? ["/d", "/s", "/c", "az", ...args] : args, { timeout, signal: context.signal });
  } catch (error) {
    if (context.signal?.aborted) throw new HttpError("timeout", "Azure CLI sign-in check timed out.");
    return cliFailure(asRecord(error), windows, "token");
  }
  const token = output.trim();
  if (!/^[A-Za-z0-9._~+/-]+=*$/.test(token)) {
    throw new HttpError("auth", "Azure CLI returned no usable management token. Run az login, then refresh.");
  }
  return token;
};

function badData(message: string): never {
  throw new HttpError("bad_response", message);
}

const rethrowAzureError = (error: unknown): never => {
  if (!(error instanceof HttpError)) throw error;
  if (error.status === 401) {
    throw new HttpError("auth", "Azure did not accept the management token. Run az login for the subscription's tenant.");
  }
  if (error.status === 403) {
    throw new HttpError("auth",
      "Azure denied the cost or budget read. Assign Cost Management Reader (or Reader) at subscription scope, then reload the plugin.");
  }
  if (error.status === 404 || error.status === 400) {
    throw new HttpError("provider_error",
      "Azure could not read cost data for the signed-in subscription. Verify the Azure CLI account and default subscription.");
  }
  if (error.code === "rate_limited") {
    throw new HttpError("rate_limited", "Azure rate limited the cost request. Wait before trying again.",
      error.status, error.retryAt);
  }
  if (error.status === 503) {
    throw new HttpError("provider_error", "Azure cost service is temporarily unavailable. Try again later.",
      error.status, error.retryAt);
  }
  throw error;
};

const continuation = (input: unknown, base: URL): URL => {
  if (typeof input !== "string" || input.length > 8192) badData("Azure returned an invalid cost continuation link.");
  let target: URL;
  try {
    target = new URL(input);
  } catch {
    return badData("Azure returned an invalid cost continuation link.");
  }
  const allowed = new Set(["api-version", "$skiptoken"]);
  const params = [...target.searchParams.entries()];
  if (target.origin !== ARM_ORIGIN || target.username || target.password || target.hash ||
      target.pathname.toLowerCase() !== base.pathname.toLowerCase() ||
      target.searchParams.getAll("api-version").length !== 1 ||
      target.searchParams.get("api-version") !== base.searchParams.get("api-version") ||
      params.some(([key]) => !allowed.has(key)) ||
      target.searchParams.getAll("$skiptoken").length > 1) {
    badData("Azure returned an invalid cost continuation link.");
  }
  return target;
};

const budgetHasFilter = (filter: unknown): boolean => {
  if (filter === undefined || filter === null) return false;
  const record = asRecord(filter);
  if (!record) return true;
  const nonEmptyList = (value: unknown): boolean => Array.isArray(value) && value.length > 0;
  if (nonEmptyList(record.and) || nonEmptyList(record.or)) return true;
  for (const key of ["dimensions", "tags"]) {
    const expression = asRecord(record[key]);
    if (expression && nonEmptyList(expression.values)) return true;
  }
  return Object.keys(record).some((key) => !["and", "or", "dimensions", "tags"].includes(key) && record[key] != null);
};

type BudgetCandidate = { amount: number; currency: string };

const parseBudgetPage = (
  body: unknown,
  now: number,
  candidates: BudgetCandidate[],
  seenBudgets: number,
): { nextLink?: string; budgets: number } => {
  const root = asRecord(body);
  if (!root || !Array.isArray(root.value)) throw new HttpError("bad_response", "Azure returned invalid budget data.");
  const values = root.value;
  let budgets = seenBudgets;
  for (const raw of values) {
    const record = asRecord(raw);
    const properties = asRecord(record?.properties);
    if (!record || !properties) throw new HttpError("bad_response", "Azure returned invalid budget data.");
    budgets++;
    const category = asString(properties.category)?.toLowerCase();
    const timeGrain = asString(properties.timeGrain)?.toLowerCase();
    if (category !== "cost" || timeGrain !== "monthly" || budgetHasFilter(properties.filter)) continue;
    const period = asRecord(properties.timePeriod);
    const start = period ? Date.parse(String(period.startDate ?? "")) : NaN;
    const endRaw = period?.endDate;
    const end = endRaw === undefined || endRaw === null ? Infinity : Date.parse(String(endRaw));
    if (!Number.isFinite(start) || Number.isNaN(end)) throw new HttpError("bad_response", "A monthly cost budget has an invalid period.");
    if (now < start || now >= end) continue;
    const amount = properties.amount;
    if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) {
      throw new HttpError("bad_response", "A monthly cost budget has no usable amount.");
    }
    const currentSpend = asRecord(properties.currentSpend);
    const currency = asString(currentSpend?.unit)?.toUpperCase();
    if (!currency) throw new HttpError("bad_response", "A monthly cost budget has no usable currency.");
    candidates.push({ amount, currency });
  }
  const next = (root as Record<string, unknown>).nextLink;
  return { nextLink: typeof next === "string" && next.length > 0 ? next : undefined, budgets };
};

const parseCostPage = (
  body: unknown,
  totals: Map<string, number>,
): { nextLink?: string; rows: number } => {
  const root = asRecord(body);
  const properties = asRecord(root?.properties);
  if (!root || !properties || !Array.isArray(properties.columns) || !Array.isArray(properties.rows)) {
    throw new HttpError("bad_response", "Azure returned invalid cost data.");
  }
  const columns = properties.columns as unknown[];
  const rowsRaw = properties.rows as unknown[];
  const names = columns.map((column) => asString(asRecord(column)?.name)?.toLowerCase() ?? "");
  const costIndex = names.findIndex((name) => ["pretaxcost", "cost", "costinbillingcurrency"].includes(name));
  const currencyIndex = names.indexOf("currency");
  if (costIndex < 0 || currencyIndex < 0) throw new HttpError("bad_response", "Azure cost data is missing cost or currency columns.");
  let rows = 0;
  for (const raw of rowsRaw) {
    if (!Array.isArray(raw) || raw.length <= Math.max(costIndex, currencyIndex)) throw new HttpError("bad_response", "Azure returned invalid cost rows.");
    const value = raw[costIndex];
    const cost = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
    const currency = asString(raw[currencyIndex])?.toUpperCase();
    if (!Number.isFinite(cost) || !currency) throw new HttpError("bad_response", "Azure returned invalid cost rows.");
    totals.set(currency, (totals.get(currency) ?? 0) + cost);
    rows++;
  }
  const next = properties.nextLink;
  return { nextLink: typeof next === "string" && next.length > 0 ? next : undefined, rows };
};

const nextMonthlyReset = (now: number): { resetAt: number; durationSeconds: number } => {
  const date = new Date(now);
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const monthStart = Date.UTC(year, month, 1);
  const resetAt = Date.UTC(year, month + 1, 1);
  return { resetAt, durationSeconds: Math.round((resetAt - monthStart) / 1000) };
};

export const fetchAzureCostBudget = async (
  scope: AzureCostScope,
  context: AdapterContext,
  getToken: (scope: AzureCostScope, context: AdapterContext) => Promise<string> = getAzureArmToken,
): Promise<AdapterResult> => {
  const token = await getToken(scope, context);
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/json",
    ClientType: AZURE_CLIENT_TYPE,
  };
  const budgetsBase = new URL(
    `${ARM_ORIGIN}/subscriptions/${scope.subscriptionId}/providers/Microsoft.Consumption/budgets?api-version=${BUDGETS_API_VERSION}`,
  );
  const candidates: BudgetCandidate[] = [];
  const seenBudgetPages = new Set<string>();
  let budgetsSeen = 0;
  let budgetTarget = budgetsBase;
  for (let page = 0; page < MAX_PAGES; page++) {
    if (seenBudgetPages.has(budgetTarget.href)) badData("Azure returned a repeated budget continuation.");
    seenBudgetPages.add(budgetTarget.href);
    const response = await context.requestJson(budgetTarget.href, {
      headers, deadlineAt: context.deadlineAt, signal: context.signal, maxBytes: MAX_BYTES,
    }).catch(rethrowAzureError);
    const parsed = parseBudgetPage(response.body, context.now(), candidates, budgetsSeen);
    budgetsSeen = parsed.budgets;
    if (!parsed.nextLink) break;
    budgetTarget = continuation(parsed.nextLink, budgetsBase);
    if (page === MAX_PAGES - 1) badData("Azure returned too many budget pages. Try again later.");
  }
  if (candidates.length === 0) {
    throw new HttpError("bad_response",
      budgetsSeen === 0
        ? "No subscription budget was found. Create an unfiltered monthly cost budget at subscription scope."
        : "No unfiltered monthly cost budget was found for this subscription. Create one at subscription scope.");
  }
  if (candidates.length > 1) {
    throw new HttpError("bad_response",
      "Multiple unfiltered monthly cost budgets were found. Keep one at subscription scope for Azure Foundry costs.");
  }
  const budget = candidates[0]!;

  const costBase = new URL(
    `${ARM_ORIGIN}/subscriptions/${scope.subscriptionId}/providers/Microsoft.CostManagement/query?api-version=${COST_API_VERSION}`,
  );
  const queryBody = JSON.stringify({
    type: "ActualCost",
    timeframe: "MonthToDate",
    dataset: {
      granularity: "Daily",
      aggregation: { totalCost: { name: "PreTaxCost", function: "Sum" } },
    },
  });
  const seenCostPages = new Set<string>();
  const totals = new Map<string, number>();
  let costTarget = costBase;
  let costRows = 0;
  for (let page = 0; page < MAX_PAGES; page++) {
    if (seenCostPages.has(costTarget.href)) badData("Azure returned a repeated cost continuation.");
    seenCostPages.add(costTarget.href);
    const response = await context.requestJson(costTarget.href, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: queryBody,
      deadlineAt: context.deadlineAt,
      signal: context.signal,
      maxBytes: MAX_BYTES,
    }).catch(rethrowAzureError);
    const parsed = parseCostPage(response.body, totals);
    costRows += parsed.rows;
    if (!parsed.nextLink) break;
    costTarget = continuation(parsed.nextLink, costBase);
    if (page === MAX_PAGES - 1) badData("Azure returned too many cost pages. Try again later.");
  }
  if (costRows === 0) {
    throw new HttpError("bad_response", "Azure has not reported any month-to-date cost yet. Try again later.");
  }
  if (totals.size !== 1) {
    throw new HttpError("bad_response",
      "Azure returned costs in multiple currencies. Azure Foundry requires one cost currency matching the budget.");
  }
  const [currency, spend] = [...totals.entries()][0]!;
  if (currency !== budget.currency) {
    throw new HttpError("bad_response", "Azure cost currency does not match the monthly budget currency.");
  }
  const { resetAt, durationSeconds } = nextMonthlyReset(context.now());
  const remainingPercent = Math.min(100, Math.max(0, ((budget.amount - spend) / budget.amount) * 100));
  return {
    windows: [{
      id: "monthly-budget",
      label: "Monthly",
      remainingPercent,
      resetAt: new Date(resetAt).toISOString(),
      durationSeconds,
      used: { value: spend, unit: budget.currency },
      limit: { value: budget.amount, unit: budget.currency },
    }],
    caps: [],
    balances: [],
    note: COST_NOTE,
  };
};
