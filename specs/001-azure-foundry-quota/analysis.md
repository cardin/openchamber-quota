# SpecKit analyze: Azure Foundry Quota

## Consistency findings before implementation

- **Resolved (REQ 1):** The baseline allowed a cap bar for spend/lifetime maxima, not a regional deployment allocation. The owner explicitly approved a separate allocation cap. The approved change is recorded in REQ 1 and ADR-035 before implementation.
- **Resolved (REQ 2 / ADR-010):** The baseline allowed only OpenCode-owned credentials. The owner approved only an explicit Azure CLI ARM allocation exception; there is no Azure CLI default, role mutation or data-plane key borrowing. REQ 2 and ADR-035 record this scope.
- **Resolved (timing):** A genuine reset cannot be inferred from bare reset numbers or `retry-after-ms`. Untimed observations must remain visible as historical with a warning, and excluded from the folded live summary. No full window duration is supplied.
- **Resolved (domain):** ARM allocation and inference meters are independently identified bridge rows. No cross-response merge; ARM model/SKU keys are explicit so the feature never interprets the API's generic `Count` as raw TPM.
- **Unverified until implementation:** real OpenCode native hook delivery and telemetry across locations; current installation v2.7.0 will be probed using mock HTTP. Live paid Azure inference is not required for fixture acceptance.

## Coverage

- FR-001/002 → T003/T004, SC-001/002.
- FR-003 → T003/T005, SC-002.
- FR-004 → T003/T004/T006/T007, SC-003/005.
- FR-005 → T002/T009, SC-004.
- FR-006 → T006/T008/T010, SC-003.
- FR-007/008 → T006/T007/T008/T010, SC-005.

Every constrained field in `data-model.md` is cited in the implementing task (T004 or T007). No operative constitution conflict. Baseline canonical docs retain authority for unchanged behavior. SpecKit prerequisite and checklist gates are run before implementation.
