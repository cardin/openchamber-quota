# Data model

- `Observation.provider`: canonical OpenCode `azure`, primary native HTTP only and public Azure inference HTTPS origin. No deployment or URL in the snapshot.
- `Observation.observedAt`: time of receipt; no new timestamp for a cached reading. One complete response supplies all shown meters.
- `Observation.meters`: at most one token and one request pair; safe integer limit > 0, remaining in `[0, limit]`, optional explicitly unit-qualified reset. No full duration or rate estimate.
- `AllocationScope.subscriptionId`: explicit subscription UUID, never published.
- `AllocationScope.region`: explicit Azure region slug. `AllocationScope.meters`: one to eight unique explicit ARM meter names, selected from public OpenAI/AIServices meter keys.
- `Allocation.cap`: selected meter identifier and label, nonnegative ARM `currentValue`, positive `limit`, and reported `Count` unit. Nothing inferred about resets or throughput units.
- `AzureStatus.error`: sanitized static guidance, differentiating nonconfiguration, token/permission failure, transient failure, and missing meter.
