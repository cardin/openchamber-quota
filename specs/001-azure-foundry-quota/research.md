# Research: Azure Foundry quota

## Passive data plane

- Decision: use `ctx.session.hook("http.response", callback, { providerID: "azure" })`, restrict to `kind: "primary"` and recognized HTTPS public Azure hosts. Observe response headers and status only; never inspect content, authorization or mutate the request/response.
- Evidence: [OpenCode V2 Server hooks](https://opencode.ai/docs/build/plugins/server/#sessions) document native HTTP response hooks, call kinds, and WebSocket invisibility. [OpenCode providers](https://opencode.ai/docs/providers/#azure) documents `azure`, both resource-name environment variables and retirement of `azure-cognitive-services` in V2. OpenCode on this host reports v2.7.0.
- Evidence: [Microsoft Foundry rate headers](https://learn.microsoft.com/en-us/azure/foundry/openai/how-to/quota#rate-limit-response-headers) distinguishes limit, remaining and reset per metric and 429 `retry-after-ms`. Its bare reset examples omit units. Explicit `s`/`ms` can be parsed; bare values, malformed values and sentinel counts cannot establish time or usable amounts. `retry-after-ms` is not a quota reset. Full duration is unknown, so no even-use estimate.
- Rejected: global network interception, alternate host proxies, recursive enrichment, spending a request to check a key, and a key-only claim to ARM quota.

## Management plane

- Decision: scope ARM to one opt-in public-cloud subscription and region, only explicit OpenAI/AIServices meter keys, and a fixed read-only endpoint/API version. Use the same-machine Azure CLI session for an ARM-audience token; apply bound and origin checks to pagination.
- Evidence: [Microsoft Foundry quota roles](https://learn.microsoft.com/en-us/azure/foundry/openai/how-to/quota#prerequisites) names Cognitive Services Usages Reader at subscription scope, and subscription Reader as broader. Resource/resource-group roles are insufficient for this regional usage endpoint. [ARM usages response](https://learn.microsoft.com/en-us/rest/api/aiservices/accountmanagement/usages/list) documents `value`, Usage fields, and `nextLink`. A read-only GET of `eastus2` using API `2025-06-01` succeeded: 342 rows, no next page, all `Count` integers; 340 positive limits. The names cover both `OpenAI` and `AIServices` and unrelated account/quota types, so units are not reinterpreted as raw TPM.
- Rejected: separate stored key, SDK/profile scraping, default CLI discovery, role enumeration, and combining regional quota with latest deployment limits.
