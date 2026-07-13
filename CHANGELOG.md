# Changelog

All notable changes to this project are documented here.

## 1.0.0 — 2026-07-13

- Added the read-only, fail-fast payment evidence verifier.
- Added the v1 evidence-packet JSON Schema and three-verdict model.
- Added four labeled synthetic fixtures covering settlement, missing ledger state, duplicate webhooks, and an unreconciled reversal.
- Added a zero-dependency Node.js test suite and exact `node --test tests/` entrypoint.
- Added the real-system adapter contract, threat model, privacy guidance, limitations, attribution, and CC0 legalcode.
