# Documentation

- [Requirements](REQUIREMENTS.md) — behaviour and acceptance criteria.
- [Design](DESIGN.md) — surfaces, components, and provider flow.
- [Interfaces](INTERFACES.md) — service routes, storage, and schemas.
- [Decisions](ADR.md) — current architecture decisions; superseded ones are in [ADR-ARCHIVE.md](ADR-ARCHIVE.md).
- [Test plan](TESTPLAN.md) — automated coverage, accessibility checks, and gaps.
- [Releases](RELEASE.md) — merge-to-release versioning and assets.
- [Contracts](contracts/README.md) — canonical JSON Schemas.

The Session Panel quota feature closed on 2026-11-25, the OpenCode credential handoff on 2026-11-30, and the Azure Foundry quota feature on 2026-12-30 ([ADR-035](ADR.md#adr-035-separate-azure-inference-rate-limits-from-allocation)); the Azure product direction was later corrected to cost/budget in [ADR-037](ADR.md#adr-037-use-azure-cost-and-budget-not-quota-or-rate-limits), superseding ADR-035/036. Waived live checks and retired paths are recorded in the [test plan](TESTPLAN.md) and [decisions](ADR.md).

## Build and test

Requires Bun 1.4 or later and Chrome for the browser tests.

```bash
bun install
bun run typecheck
bun test
bun run test:a11y
bun run build
```

The build writes the section, settings, service, and self-contained OpenCode plugin bundles. The plugin uses only runtime built-ins, not installed packages or `node:https`.
