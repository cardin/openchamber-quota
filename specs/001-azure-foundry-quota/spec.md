# Feature Specification: Azure Foundry Quota

**Feature Branch**: `feat/azure-foundry-quota`
**Created**: 2026-12-30
**Status**: Draft implementation proposal
**Input**: Show Azure Foundry quota alongside existing OpenCode providers and explain how to verify Azure quota-reading permission.

## Clarifications

### Session 2026-12-30

- Q: Which data is in scope? → A: Passively observe ordinary Azure inference and separately show regional subscription allocation after explicit configuration and Azure CLI sign-in. The owner approved the allocation path on 2026-12-30.
- To keep the display bounded, show the qualifying response from the latest primary inference request with usable data; do not combine measurements across deployments or responses. A delayed older request cannot displace a newer observed request.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - See recent Azure inference rate limits (Priority: P1)

As an Azure user in OpenCode, I can see the last observed token and request rate limits in Quotas without additional inference calls.

**Why this priority**: It gives a key-based user genuine quota feedback while preserving the existing inference workflow.

**Independent Test**: Make one ordinary Azure inference against a simulated provider that publishes rate limits. Confirm Quotas shows the known values, then let them age.

**Acceptance Scenarios**:

1. **Given** an ordinary Azure response with valid rate limits, **when** Quotas receives it, **then** it shows the reported percentages and counts with the original observation time.
2. **Given** responses from different deployments, **when** a newer response includes only a token reading, **then** it replaces the previous reading without reusing the previous request reading.
3. **Given** no usable reset is reported, **when** a limit is shown, **then** the display indicates the missing reset and never invents timing or treats an old sample as a current rate limit.
4. **Given** a deployment does not publish these measurements, **when** Azure inference runs, **then** Quotas does not invent numbers or perform a probe.

### User Story 2 - Read Azure allocation and check access (Priority: P2)

As an Azure user, I can opt in to see how much regional quota is allocated for my chosen meters and find out how to fix a permission problem.

**Why this priority**: A valid inference key is not evidence of access to subscription-level allocation.

**Independent Test**: Configure a subscription, region and meter, then exercise both successful and denied regional reads.

**Acceptance Scenarios**:

1. **Given** the intended Azure sign-in, subscription and region, **when** the check succeeds, **then** its output confirms permission without exposing identifiers or raw usage data.
2. **Given** the check fails, **when** I consult the instructions, **then** I can distinguish sign-in, subscription/scope and access failures and identify the least-privilege role.
3. **Given** allocation is explicitly configured, **when** quota refreshes, **then** Quotas shows the selected allocation separately from inference limits and never assigns a reset.
4. **Given** allocation is not configured, **when** quota refreshes, **then** there are no Azure management requests or CLI calls.

### Edge Cases

- Missing fields, invalid numbers, disabled/unbounded sentinels, and throttled responses can occur. Publish only usable field pairs from the same response.
- Local state may contain a pre-Azure snapshot or hidden providers. Preserve applicable preferences and historical readings when the provider set expands.
- No Azure model calls after setup, unavailable response hooks, and transports without an HTTP response may yield no Azure sample.
- Allocation may be zero, a configured meter may not exist in the selected region, and results may be paginated.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Observe Azure rate-limit measurements from user-requested inference; do not read its credentials, intercept its content, alter requests/responses or issue new inference.
- **FR-002**: Present one latest qualifying response as an observed deployment rate limit, never as subscription quota. Keep its true timestamp and avoid mixing deployments, unrelated calls, or measurements from different responses.
- **FR-003**: Show only valid limits and remaining amounts. Use timing only where provider semantics establish it; expired or aging readings cannot imply live headroom.
- **FR-004**: Publish only normalized, nonidentifying quota data; keep raw response metadata and resource, deployment, account and credential identifiers out of quota storage, diagnostics and UI.
- **FR-005**: Preserve regular refresh, display, configuration and error behavior for the existing providers.
- **FR-006**: Document a read-only effective permission check for subscription quota and explain the inference-key boundary, grant scope and recovery for expected denial.
- **FR-007**: Read public-cloud Azure subscription allocation only when the user explicitly supplies the subscription, region and meter selection. Use a signed-in Azure CLI identity; keep management credentials and raw results on the OpenCode side.
- **FR-008**: Present usage against limit for each selected meter as allocation, without a reset or consumption estimate. Report credential, scope and permission failures with actionable, sanitized guidance.

### Key Entities

- **Azure observation**: One response's time and its valid request/token measurements, with independently known timing if available.
- **Permission check**: A read of the requested subscription and region's quota with the caller's signed-in Azure identity.
- **Azure allocation**: A selected regional subscription meter and its allocated amount and limit.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: One simulated Azure inference with both measurements results in two correct readings; Quotas initiates zero inference requests.
- **SC-002**: For sequential observations, UI and stored quota agree with the newest qualifying response; expired/untimed readings cannot dominate the live summary.
- **SC-003**: Read-only permission guidance reports the result of the effective call, never guesses role membership, and emits no credentials or subscription IDs.
- **SC-004**: Existing provider refresh, snapshot validation, upgrade, and preference tests pass.
- **SC-005**: An opted-in read of a fixture with multiple pages publishes the selected valid meters; a denied or disabled setup publishes no allocation numbers.

## Assumptions

- The user runs a supported OpenCode version with Azure HTTP model calls on the same server process as the quota coordinator.
- Supported sample is the most recent qualifying primary Azure response for the bound bridge, across supported OpenCode locations. The UI describes it generically to avoid disclosing resource/deployment identity.
- The initial allocation support is public-cloud Azure and accepts up to eight explicit model/SKU usage meters. It does not enumerate resources or change roles.
