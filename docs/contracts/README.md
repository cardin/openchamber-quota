# Contracts

Canonical JSON Schemas for the quota extension:

- [quota-snapshot.schema.json](quota-snapshot.schema.json) — the service snapshot returned by `GET /snapshot`.

The service validates snapshots against the snapshot schema at runtime, and contract tests load that schema. Prose endpoint and storage rules are in [INTERFACES.md](../INTERFACES.md).
