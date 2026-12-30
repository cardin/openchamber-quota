# Test Plan

## Automated layers

- **Unit** (`tests/unit/`): normalization (including shared window resets) and reset formatting, historical and unconfigured rendering, caps/balances, preferences and first-success reconciliation, folded status summary selection and truncation, service event delivery, plugin scheduling, refresh cleanup, plugin HTTP/credentials/errors/loop/lock takeover, Azure cost/budget parsing, CLI-default resolution and legacy negotiation, bridge service/descriptor, snapshot merge, secrets, accessibility helpers, provider adapters, settings markup and release version selection.
- **Contract** (`tests/contract/`): service auth, bridge auth isolation, version negotiation and complete-result validation, settings concurrency/persistence, all-provider refresh, snapshot/settings event emission, and snapshot/provider/plugin coverage.
- **Integration** (`tests/integration/`): six-source rendering, shared pre-data choices, selection persistence, historical, caps/balances, outage recovery and the six-provider cache upgrade with fixtures.
- **Accessibility** (`tests/a11y/*.pw.ts`): Playwright contrast, tab order, shared controls, collapse persistence, two-client settings sync and transient settings recovery. Run `bun run test:a11y`; Chrome is the default (`PW_CHANNEL` overrides).
- **Release/build**: `tests/unit/release-version.test.ts` and `scripts/release/check-version.ts` cover conventional bumps, matching manifests and bundle verification; CI tags the merged commit. Checks: `bun run typecheck`, `bun test`, `bun run build`, `openchamber-guest-check .`.

## Last verified (2026-12-30)

Typecheck, 294 Bun tests, 12 Playwright checks, four bundles and the guest package check passed. Azure Foundry cost/budget checks passed, including budget selection (unique unfiltered monthly cost, including open-ended periods), cost query page totals, currency and reset handling, sanitized CLI/auth/HTTP failures, Windows launch arguments, legacy cache/quota-row removal, v1/v2/v3 negotiation, and persisted-epoch invalidation when the CLI default subscription changed across reload. Earlier live checks covered the OpenChamber 2.8.0 host round-trip and mount, managed plugin delivery, a complete six-provider cycle, OpenAI, Zen, Tavily, Zen refresh after restart, and remote OpenCode over WSL SSH. The 2.12.1 host status summary, plugin option editing and service events were verified by fixtures and SDK contract tests only; live host checks remain open. Exa team credits and the live two-client session were skipped by the owner; Windows uses the inherited per-user profile ACL.

## Requirement coverage

| Requirement | Primary checks | Status |
| --- | --- | --- |
| REQ 1 | `tests/unit/display.test.ts`, `normalize.test.ts`, `style.test.ts`, `caps-balances.test.ts`, `azure-cost.test.ts`; `tests/integration/us3.test.ts`; `tests/a11y/accessibility.pw.ts` | Pass with fixtures; live outage/historical waived. Host themes/zoom unverified. Azure budget reset/currency/note verified. |
| REQ 2 | `tests/contract/coverage.test.ts`, `plugin-bridge.test.ts`; `tests/unit/plugin-*.test.ts`, `bridge-service.test.ts`, `providers.test.ts`, `secrets.test.ts`, `azure-cost.test.ts`, `bridge-descriptor.test.ts`; `tests/integration/us1.test.ts`; `tests/a11y/settings-sync.pw.ts` | Pass with fixtures; live load, six-provider cycle, OpenAI, Zen, Tavily, Zen restart, remote topology and local Azure smoke passed. Exa credits and live two-client skipped; live signed-in cost probe passed; Windows CLI and host-managed Azure options unverified. |
| REQ 3 | Manifest check, isolated host mount/collapse, `tests/unit/summary.test.ts`, `tests/a11y/accessibility.pw.ts`, `tests/a11y/collapse-persistence.pw.ts` | Pass with fixtures; live folded summary unverified; header controls remain glyph-labelled under the host API. |
| REQ 4 | `tests/unit/preferences.test.ts`, `settings-view.test.ts`, `display.test.ts`; `tests/integration/us2.test.ts`; `tests/contract/settings.test.ts`; `tests/a11y/collapse-persistence.pw.ts`, `settings-sync.pw.ts` | Pass with fixtures; live two-client skipped. |

The Go adapter regression test verifies that a missing Console 5h reset is recovered from the Go usage API without changing valid weekly or monthly meters; live verification on 2026-11-25 confirmed the fallback.

Shared sign-in tests (ADR-029) verify that Go and Zen resolve the `opencode` integration, that a missing sign-in names OpenCode once, and that a credential rejected by both Go endpoints is reported as not configured while network and bad-response failures keep their codes. Live confirmation that the shared sign-in reads Go meters is pending an OpenCode restart; Zen already reads with it.

Credential-recovery scheduling (ADR-030) is covered by `tests/unit/plugin-scheduler.test.ts`: `auth` never escalates the failure count, manual and credential-event triggers bypass the failure backoff while keeping the 30-second floor and `Retry-After`, and a credential change clears the provider's failure state.

Shared window resets (ADR-031) are covered by `tests/unit/normalize.test.ts` and `display.test.ts`: a shorter window shows and expires with an earlier longer-window reset, keeps its own schedule for the even-use estimate, and a window without a usable duration or reset time keeps its own.

Reconnect coverage checks that a scheduled wait keeps a recent cached reading quiet, preserves known provider failures, and still marks readings stale at ten minutes. The Playwright collapse test also checks that the Quotas header controls work after a project switch with the iframe still mounted.

Mount coverage in `tests/unit/refresh.test.ts` checks that starting the panel loads the snapshot without posting a refresh, and that an unavailable snapshot still requests one refresh.

## Accessibility

Accessibility checks also confirm the section iframe body is transparent so the host card surface shows through (ADR-034, `tests/unit/style.test.ts`). Playwright uses the real section/settings CSS with light and dark host tokens: contrast (4.5:1 text, 3:1 bars), the even-use marker, settings-only auth details, the provider-header hit area, shared display controls, row warnings on hover/focus, the 320px header `⚠` control, and the refresh action appearing in the header only on panel hover with its in-panel keyboard fallback. Other host themes and higher zoom levels remain unverified.

## Known gaps

Live host verification of the 2.12.1 additions (folded status summary, Settings → Extensions plugin option edit/hot reload, keep-running service and service event reloads) is pending. Live Azure cost read succeeded via read-only CLI probes and the production adapter retry after one sanitized `rate_limited` response. Windows Azure CLI execution and host-managed Azure option editing remain unverified. The owner waived package approval/recovery, outage/historical, Exa team-credit and live two-client checks; coordinator upgrade is not required.

Azure Foundry cost/budget covers REQ 1/2 via `tests/unit/azure-cost.test.ts`, `bridge-descriptor.test.ts`, `plugin-bridge.test.ts`, `bridge-service.test.ts`, `snapshot-merge.test.ts`, `display.test.ts` and `tests/integration/us1.test.ts`. Tests cover budget/cost pagination and parsing, unique unfiltered monthly budget selection (including omitted/null endDate), stale `currentSpend` rejection, currency matching/mismatch, month reset calibration, empty current month, zero/multiple/filtered budgets, 401/403/404/429/503 and CLI failure sanitization, Windows CLI launch arguments, scope fingerprint/epoch invalidation on CLI-default subscription switch, legacy v1/v2 peer compatibility, and removal/hiding of old Azure quota rows from cache and snapshots. Local read-only `az rest` probes verified one subscription monthly cost budget and matching month-to-date Cost Management spend for the signed-in Azure CLI; the production adapter then exercised sanitized 429 handling on one attempt and returned matching sanitized budget/spend values without identifiers on retry. Windows Azure CLI execution and host-managed Azure option editing remain unverified.
