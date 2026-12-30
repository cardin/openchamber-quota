import type { Adapter } from "./types.ts";
import type { ProviderKind } from "../core/types.ts";
import { codexAdapter } from "./codex.ts";
import { exaAdapter } from "./exa.ts";
import { openCodeGoAdapter } from "./opencode-go.ts";
import { openCodeZenAdapter } from "./opencode-zen.ts";
import { openRouterAdapter } from "./openrouter.ts";
import { tavilyAdapter } from "./tavily.ts";

export const ADAPTERS = {
  codex: codexAdapter,
  exa: exaAdapter,
  "opencode-go": openCodeGoAdapter,
  "opencode-zen": openCodeZenAdapter,
  openrouter: openRouterAdapter,
  tavily: tavilyAdapter,
} satisfies Record<Exclude<ProviderKind, "azure-foundry" | "azure-allocation">, Adapter>;
