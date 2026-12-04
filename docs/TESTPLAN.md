# Test Plan

## Automated layers

- **Unit** (`tests/unit/`): normalization, benchmark/reset formatting, historical and unconfigured rendering, caps/balances, preferences and first-success reconciliation, plugin scheduling, refresh cleanup, plugin HTTP/credentials/errors/loop/lock takeover, bridge service/descriptor, snapshot merge, secrets, accessibility helpers, provider adapters, provider status and settings markup, and release version selection.
- **Contract** (`tests/contract/`): service auth, bridge auth isolation and complete-result validation, settings concurrency/persistence, all-provider refresh, and snapshot/provider/plugin coverage. The custom-provider schema, store and connection CRUD tests were removed with the path ([ADR-025](ADR.md#adr-025-retire-custom-provider-support)).
- **Integration** (`tests/integration/`): six-source rendering, shared pre-data choices, selection persistence, historical, caps/balances and outage recovery with fixtures.
- **Accessibility** (`tests/a11y/*.pw.ts`): Playwright contrast, tab order, shared controls, collapse persistence, two-client settings sync and transient settings recovery. Run `bun run test:a11y`; Chrome is the default (`PW_CHANNEL` overrides).
- **Release**: `tests/unit/release-version.test.ts` covers conventional bump selection and the pre-1.0 rules. `scripts/release/check-version.ts` requires both manifests to carry the same version, newer than the target branch and the latest tag, and CI rebuilds the committed bundles before tagging. OpenCode 2.4.3 installed a locally staged release tag using the documented Git spec and published a six-provider snapshot to the extension service without credentials.
- **Build checks**: `bun run typecheck`, `bun test`, `bun run build`, `openchamber-guest-check .`.

**Current evidence (2026-12-01):** typecheck, actionlint, 232 Bun tests, 10 Playwright checks and four bundles passed. The custom-provider removal reduced the Bun suite by the deleted adapter, credential-store, service-scheduler and connection-CRUD tests ([ADR-025](ADR.md#adr-025-retire-custom-provider-support)). The guest check was not rerun after this removal because the command is not available in this environment; it last passed before the change. Browser fixtures cover the full-width settings layout, no Usage card, provider status details, approval refusal, collapse persistence, header error/warning ordering, two-client settings and stale waiting visibility. Unit fixtures cover the current Zen per-model usage shape, the retired budget endpoint and Exa warning severity. The built plugin loads from a folder with no installed packages, imports only runtime built-ins, and standalone OpenCode 2.4.2 published autonomous and solicited six-provider cycles without credentials. A loopback smoke verified descriptor publish/cleanup, token-group isolation, all-provider admission, complete six-entry acknowledgement, settings revision and `/quota` absence. A live adapter check against the current Zen account returned a fresh request count.

**Tooltip regression (2026-12-02, REQ 3 / ADR-023):** 233 Bun tests, 11 Playwright checks, typecheck and all four bundles passed with Bun 1.4.4. Hover/focus details are floating, preserve row/bar positions and fit a 320px short iframe. This corrects the existing icon-only design, with no contract or feature-spec change; the rebuilt section is not yet installed in the running extension.

Live checks confirmed managed plugin delivery and coordinator behavior, a complete six-provider cycle, OpenAI, Zen, Tavily, and remote OpenCode over WSL SSH. Zen refresh after restart was verified on 2026-11-30. Exa team credits and the live two-client session were skipped by the owner; coordinator upgrade, package approval/recovery and outage/historical checks were removed by owner decision. Windows uses the inherited per-user profile ACL; the descriptor holds only a per-start bridge token, not provider credentials.

## Requirement coverage

| Requirement | Primary checks | Status |
| --- | --- | --- |
| REQ 1 | `tests/unit/display.test.ts`, `normalize.test.ts`, `style.test.ts`, `caps-balances.test.ts`; `tests/integration/us3.test.ts`; `tests/a11y/accessibility.pw.ts` | Pass with fixtures; live outage/historical check waived by owner. Host themes/zoom remain unverified. |
| REQ 2 | `tests/contract/coverage.test.ts`, `plugin-bridge.test.ts`; `tests/unit/plugin-*.test.ts`, `bridge-service.test.ts`, `providers.test.ts`, `secrets.test.ts`; `tests/integration/us1.test.ts`; `tests/a11y/settings-sync.pw.ts` | Pass with fixtures. Live managed load, six-provider cycle, OpenAI, Zen, Tavily, Zen restart and remote topology passed; Exa credits and live two-client were skipped; approval/outage checks were removed. |
| REQ 3 | Manifest check, isolated host mount/collapse, `tests/a11y/accessibility.pw.ts`, `tests/a11y/collapse-persistence.pw.ts` | Pass with fixtures; header controls remain glyph-labelled under the host API limitation. |
| REQ 4 | `tests/unit/preferences.test.ts`, `settings-view.test.ts`, `display.test.ts`; `tests/integration/us2.test.ts`; `tests/contract/settings.test.ts`; `tests/a11y/collapse-persistence.pw.ts`, `settings-sync.pw.ts` | Pass with fixtures; live two-client verification skipped by owner. |

The Go adapter regression test verifies that a missing Console 5h reset is recovered from the Go usage API without changing valid Console weekly or monthly meters; live verification on 2026-11-25 confirmed the fallback.

Shared sign-in tests (ADR-029) verify that the Go and Zen rows resolve the `opencode` integration, that a missing sign-in names OpenCode once, and that a credential rejected by both Go endpoints is reported as not configured while network and bad-response failures keep their codes. Live confirmation that the current shared sign-in reads Go meters is pending an OpenCode restart after installing this build; Zen already reads with that sign-in.

Credential-recovery scheduling (ADR-030) is covered by `tests/unit/plugin-scheduler.test.ts`: `auth` never escalates the failure count, manual and credential-event triggers bypass the failure backoff while keeping the 30-second floor and `Retry-After`, and a credential change clears the provider's failure state.

## Manual verification

The 2026-11-24 OpenChamber 2.8.0 baseline passed the guest package check and host round-trip. Host fixtures covered missing/expired windows, isolated provider errors, mount/manual/periodic/reset refresh, no refresh while collapsed, session switching, restart, caps/balances and secret-free snapshots. The 0.2.x checks covered Remaining/Used, removal of the TLS setting, the key visibility eye and hidden unverified providers. Live checks passed for the three README setup options, including the Go missing-5h fallback; the user confirmed the quickstart and session switch.

## Accessibility

Playwright uses the real section/settings CSS with light and dark host tokens. It checks contrast (4.5:1 text, 3:1 bars), the even-use marker, settings-only auth details, the provider-header hit area, shared display controls, row-level warning tooltips on hover/keyboard focus, and the header `⚠` control with click details at 320px.

Live host measurements on 2026-11-24: settings text **4.95:1 / 5.99:1**, status text **5.27:1 / 6.68:1**, bar fill vs track **4.18:1 / 5.55:1**, fill vs panel **4.89:1 / 6.46:1** (light/dark). Other host themes and higher zoom levels are not covered.

## Known gaps

No outstanding live acceptance checks. The owner waived package approval/recovery, outage/historical, Exa team-credit and live two-client checks; coordinator upgrade is not required. Managed delivery, six-provider reads, OpenAI, Zen, Zen restart, Tavily and remote topology are verified. Host themes and higher zoom levels remain unverified.
