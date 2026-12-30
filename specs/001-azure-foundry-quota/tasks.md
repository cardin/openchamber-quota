# Tasks: Azure Foundry Quota

## Phase 1: Setup

- [x] T001 Resolve branch-local SpecKit context and document approved acquisition boundaries in `specs/001-azure-foundry-quota/research.md` and `docs/ADR.md`.

## Phase 2: Foundational

- [x] T002 Register two Azure rows and keep bridge/schema/preferences backward compatible in `src/core/bridge.ts`, `src/core/types.ts`, `src/service/bridge.ts`, `docs/contracts/quota-snapshot.schema.json`.

## Phase 3: User Story 1 - Observe Azure inference

Independent test: A normal primary request with synthetic Azure headers yields one independent observation without an inference probe.

- [x] T003 [US1] Exercise filtered hook events, invalid/missing headers, publication timing, cross-deployment replacement and other provider behavior in `tests/unit/azure-observation.test.ts` and `tests/unit/plugin-bridge.test.ts`.
- [x] T004 [US1] Observe and publish `Observation.provider`, `Observation.observedAt` and `Observation.meters` from `data-model.md` in `src/opencode-plugin/azure-observation.ts` and `src/opencode-plugin/index.ts`.
- [x] T005 [US1] Render historical observations, missing resets and safe summaries in `src/section/view/window.ts`, `src/section/view/providers.ts`, and `tests/unit/azure-observation.test.ts`.

## Phase 4: User Story 2 - Read subscription allocation

Independent test: A signed-in CLI and real/mock ARM regional read publish selected allocation caps, while denied, disabled, wrong-scope and failure cases produce no fabricated values.

- [x] T006 [US2] Exercise realistic CLI/ARM auth, request scope, selected meters, pagination, denial, throttling and redaction in `tests/unit/azure-allocation.test.ts`.
- [x] T007 [US2] Validate `AllocationScope.subscriptionId`, `AllocationScope.region`, `AllocationScope.meters` and implement `Allocation.cap` and `AzureStatus.error` per `data-model.md` in `src/providers/azure-allocation.ts`, `src/opencode-plugin/index.ts`, `package.json`.
- [x] T008 [US2] Document configuration, meter discovery and effective permission verification in `README.md` and `specs/001-azure-foundry-quota/quickstart.md`.

## Phase 5: Polish & cross-cutting concerns

- [x] T009 Verify the complete eight-provider bridge, compatibility and test coverage in `tests/contract/coverage.test.ts`, `tests/contract/service-api.test.ts` and existing suites.
- [x] T010 Run live read-only ARM and bounded local smoke checks, build tracked bundles, record evidence in `specs/001-azure-foundry-quota/verification.md`, and run convergence without deleting spec artifacts.

## Dependencies & Execution Order

T001 → T002 → US1 and US2 → T009/T010. Tests precede their implementation; the two acquisition paths are independent except for the bridge registration. No parallel agents.

## Phase 6: Convergence

- [x] T011 Set and verify the next release version and rebuild tracked artifacts under Bun 1.4.4 per `docs/RELEASE.md` (partial).
- [x] T012 Negotiate both released and current bridge variants, preserving old peers and cached selections per FR-005 in `src/core/bridge.ts`, `src/opencode-plugin/bridge.ts`, and `src/service/bridge.ts` (contradicts).
- [x] T013 Capture ordered native responses across Request replacement per FR-001/002 in `src/opencode-plugin/azure-observation.ts` (partial).
- [x] T014 Invalidate previous ARM scope before work, reject late old-scope results and preserve ordinary cache per FR-007/008 in `src/opencode-plugin/index.ts` and `src/service/snapshot.ts` (contradicts).
- [x] T015 Keep passive refresh projection off and render a cloud icon in Quotas and settings per US1/AC4 in `src/service/snapshot.ts` and `src/section/view/icons.ts` (partial).
- [x] T016 Rerun targeted and full checks and record mixed-version and native smoke evidence in `specs/001-azure-foundry-quota/verification.md`.

## Phase 7: Convergence

- [x] T017 Serialize bridge publications, preserving manual acknowledgement/retry and prompt passive updates per FR-002/005 in `src/opencode-plugin/index.ts` and `tests/unit/plugin-bridge.test.ts` (contradicts).
- [x] T018 Publish invalid or disabled local allocation setup independently of ARM cooldown per FR-007/008 in `src/opencode-plugin/index.ts`, `tests/unit/bridge-descriptor.test.ts` and `tests/unit/plugin-bridge.test.ts` (partial).
- [x] T019 Rerun targeted and full checks with rebuilt bundles; record convergence evidence in `specs/001-azure-foundry-quota/verification.md`.

## Phase 8: Convergence

- [x] T020 Prioritize same-cycle manual acknowledgements, coalesce shared results and bound publication/cycle work by the admitted deadline per FR-005 in `src/opencode-plugin/index.ts` and `tests/unit/plugin-bridge.test.ts` (partial).
- [x] T021 Run focused and full checks after rebuilding bundles and record the deadline-order proof in `specs/001-azure-foundry-quota/verification.md`.

## Phase 9: Convergence

- [x] T022 Contain drain lock-read failures, settle queued waiters, preserve manual retry and report a sanitized diagnostic per FR-005 in `src/opencode-plugin/index.ts` and `tests/unit/plugin-bridge.test.ts` (contradicts).
- [x] T023 Rebuild changed bundles, run focused and full checks, and record the lock-rejection regression in `specs/001-azure-foundry-quota/verification.md`.

## Phase 10: Convergence

- [x] T024 Persist the allocation epoch durably before new-scope registration, clear stale service scope first, and retry failed saves without publishing or ARM work per FR-007/008 in `src/opencode-plugin/index.ts` and `tests/unit/plugin-bridge.test.ts` (contradicts).
- [x] T025 Rebuild the changed bundle, run focused and full checks, and record transient/persistent save failure and restart proof in `specs/001-azure-foundry-quota/verification.md`.

## Phase 11: Convergence

- [x] T026 Preserve queued/current publication jobs in order across lock-read failure with timer-paced retry and no waiter drop or duplication per FR-005 in `src/opencode-plugin/index.ts` and `tests/unit/plugin-bridge.test.ts` (partial).
- [x] T027 Link timing to the durable allocation epoch, write timing before marker, and recover changed-scope scheduling on restart across marker/timing failure points per FR-007/008 in `src/opencode-plugin/index.ts`, `src/opencode-plugin/scheduler.ts`, `tests/unit/plugin-bridge.test.ts`, and `tests/unit/bridge-descriptor.test.ts` (partial).
- [x] T028 Rebuild changed bundle, run focused and full checks, and record publication retry and persistence crash-point proof in `specs/001-azure-foundry-quota/verification.md`.
