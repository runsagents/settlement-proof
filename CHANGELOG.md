# Changelog

All notable changes to this project are documented here.

## 2.0.0 · 2026-12-12

- Added Settlement Investigator, a read-only workspace for four merchant disputes and four control cases.
- Added local model runs, an optional OpenAI adapter and a replay with independent scoring.
- Required an independent fee rate for the original snapshot verifier. A missing rate now blocks a positive verdict. A swapped fee and merchant share now cause a mismatch.
- Preserved the original settlement examples, command and repository address.

## 1.0.0 — 2026-07-13

- Added the read-only, fail-fast payment evidence verifier.
- Added the v1 evidence-packet JSON Schema and three-verdict model.
- Added four labeled synthetic fixtures covering settlement, missing ledger state, duplicate webhooks, and an unreconciled reversal.
- Added a zero-dependency Node.js test suite and exact `node --test tests/` entrypoint.
- Added the real-system adapter contract, threat model, privacy guidance, limitations, attribution, and CC0 legalcode.
