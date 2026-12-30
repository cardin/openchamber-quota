# Implementation Plan: Azure Foundry Quota

**Branch**: `feat/azure-foundry-quota` | **Date**: 2026-12-30 | **Spec**: [spec.md](spec.md)

## Summary

Add two independent Azure bridge entries: deployment rate limits passively observed on the OpenCode V2 response hook and opt-in ARM regional allocation for explicit model/SKU meters. Reuse the existing provider scheduling, bridge and UI contracts except where a passive entry needs publication without polling.

## Technical Context

- TypeScript, Bun tests and bundles, OpenCode V2 server hook, OpenChamber SDK 2.12.1, optional local Azure CLI.
- One bounded passive sample per bound bridge and up to eight configured ARM meters. No new endpoints or credential storage. Target same-machine OpenCode/OpenChamber; CLI must be on the OpenCode process PATH.
- Existing one-second bridge discovery, ten-second operation budget and retry policy. Observation publication uses existing polling eligibility; no inference probe.

## Constitution Check

`.specify/memory/constitution.md` is an unratified template and introduces no operative principles. `AGENTS.md`, living requirements and ADR-035 govern the approved scope. Pre/post design gate: Azure ARM uses only the approved opt-in exception; documented reset uncertainty, privacy, minimum privilege and direct permission checking are preserved. No branch switch, commit or publication.

## Project Structure

- `src/opencode-plugin/`: observe primary Azure responses, route allocation configuration and keep all-provider publication.
- `src/providers/azure-allocation.ts`: obtain short-lived ARM credentials and read/normalize selected ARM meters using the existing HTTPS bounded transport.
- `src/core/`, `src/service/`, `docs/contracts/`: register the two rows, preserve cached baseline, update schemas.
- `src/section/view/`: show observed/untimed rate limits and actionable allocation status.
- `package.json` and `README.md`: typed options, activation, permission and discoverability guidance.
- `tests/unit/`, `tests/contract/`, `tests/integration/`: parser, secure credential/HTTP/CLI failure paths, bridge/upgrade and cross-provider behavior.

## Design Artifacts

[Research](research.md), [model](data-model.md), [contract](contracts/azure-quota.md), [quickstart](quickstart.md).
