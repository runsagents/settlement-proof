# Payment snapshots

## Evidence-packet schema

The normative JSON Schema is [`schemas/evidence-packet.schema.json`](../schemas/evidence-packet.schema.json). Each packet contains:

- `claim`: payment ID, claimed outcome, integer minor-unit amount, and currency.
- `evidence.processor`: observed processor state.
- `evidence.ledger`: normalized entries plus the balance invariant.
- `evidence.idempotency`: retry and applied-effect counters.
- `evidence.reconciliation`: the reconciliation job result.
- `evidence.compensatingAction`: observed compensation, including an empty list when none exists.
- `verdict`: `PROVED`, `MISMATCH`, or `UNVERIFIABLE`.
- `halted`: whether fail-fast stopped evaluation, where, and why.

`PROVED` requires every evaluated system to pass and no unavailable evidence. `MISMATCH` means observed state contradicts the claim. `UNVERIFIABLE` means evidence is absent, incomplete, pending, or malformed without an observed contradiction.

## Adapter contract for real systems

Supply only full SETTLED or REVERSED claims. Each ledger entry needs a unique ID. No live integrations are included. Map real read APIs into one local state snapshot with the same shape as `fixtures/*/scenario.json`:

```js
const snapshot = {
  synthetic: false,
  observedAt: new Date().toISOString(),
  claim: { paymentId, outcome, amountMinor, currency },
  systems: {
    agreement: { feeBps: await readContractRateAtSale(paymentId) },
    processor: await readProcessor(paymentId),
    ledger: { entries: await readLedgerEntries(paymentId) },
    idempotency: await readIdempotencyState(idempotencyKey),
    reconciliation: await readReconciliationResult(paymentId),
    compensatingActions: await readCompensatingActions(paymentId)
  }
};
```

Adapters must:

- expose read-only methods; do not pass mutation-capable clients to the verification step;
- return processor and reconciliation fields as `paymentId`, `outcome`, `amountMinor`, and `currency`;
- use a fee rate from the applicable merchant agreement, in integer basis points from 0 to 9999. The verifier rounds the fee to the nearest minor unit, with half units rounded up. It expects one clearing entry, one merchant payable and one fee per posting type. A missing rate prevents a positive verdict.
- return ledger entries as `entryId`, `paymentId`, `account`, `kind`, `status`, `amountSignedMinor`, and `currency`;
- return idempotency fields as `key`, `attempts`, `appliedEffects`, `duplicatesSuppressed`, and `lastResult`;
- return reconciliation `result` as `MATCHED`, `MISMATCH`, `PENDING`, or `NOT_RUN`;
- return compensating actions as `{ type, status, reference }` records;
- use one logical observation window and preserve each source's stable correlation identifiers;
- write the snapshot to a protected temporary path, run the verifier, retain the packet according to policy, then delete the snapshot through an operator-approved workflow.

Run the mapped snapshot with:

```sh
node scripts/verify-fixture.mjs /protected/path/payment-state-snapshot.json
```

## Threat model & privacy

The verifier assumes the snapshot is an honest, sufficiently fresh rendering of the supplied sources. It detects cross-system disagreement, missing evidence, unbalanced ledger entries, duplicate applied effects, and incomplete reconciliation. It fails closed when evidence is missing and fails fast when evidence contradicts the claim.

The verifier does not authenticate a snapshot, defeat a compromised adapter, establish database isolation, or protect against all sources colluding on the same false state. Operators should query independently authorized read replicas or APIs, include stable source record IDs, record observation time, and protect packet integrity in their own audit system.

Payment evidence can be sensitive. Never place API keys, authorization headers, PANs, bank details, customer names, email addresses, or raw provider payloads in a snapshot. Use opaque payment and entry identifiers, integer minor units, least-privilege read credentials, encrypted temporary storage, restrictive file permissions, bounded retention, and access logging. Synthetic fixtures are clearly marked and contain no customer data.
