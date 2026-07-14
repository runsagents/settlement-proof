# settlement-proof

| | |
|---|---|
| **Problem** | A processor can say settled while the ledger idempotency store or reconciliation state disagrees |
| **Theory** | [Transaction reconciliation](https://www.moderntreasury.com/learn/what-is-transaction-reconciliation) compares records across systems to expose discrepancies |
| **This tool** | A read-only verifier blocks payment completion until four systems of record agree |

```mermaid
flowchart LR
  A[Payment claim] --> B[Processor state]
  B --> C[Ledger entries]
  C --> D[Idempotency state]
  D --> E[Reconciliation result]
  E --> F[Evidence packet]
  F --> G[Proved or halted]
```


The payment airlock for AI agents that touch real money — by [@runsagents](https://x.com/runsagents). (Money-stakes verification; distinct from similarly named projects.)

## The processor said success. The ledger disagreed.

**Synthetic failure story.** An agent received a processor `SETTLED` response and declared the payment done. The internal ledger contained no entries. If the agent had trusted the response, the processor receivable, merchant payable, fee balance, and later reconciliation would have drifted apart.

`settlement-proof` extends the [airlocks](https://github.com/runsagents/airlocks) doctrine—verify state, not words—to payment outcomes. It creates a read-only evidence packet and blocks “done” when the systems of record do not agree. It does not repair, retry, reverse, refund, or post anything.

## The four systems that must agree

1. **Processor:** the provider's payment identifier, terminal outcome, amount, and currency.
2. **Internal ledger:** posted double-entry records for the payment and a zero-sum signed-minor-unit invariant.
3. **Idempotency store:** attempts, exactly one applied effect, and an accounting for every suppressed duplicate.
4. **Reconciliation job:** a completed match for the same payment, outcome, amount, and currency.

The packet also records observed compensating actions. Compensation is evidence, not a fifth source allowed to overrule disagreement among the four systems.

## Install

Install as an agent skill:

```sh
npx skills add runsagents/settlement-proof
```

Or install manually by copying this repository into your agent's skills directory:

```sh
mkdir -p ~/.agents/skills/settlement-proof
cp -R README.md SKILL.md CHANGELOG.md ATTRIBUTION.md LICENSE package.json schemas scripts fixtures tests ~/.agents/skills/settlement-proof/
```

Node.js 18 or newer is the only runtime requirement. There are no package dependencies.

## One failing synthetic walkthrough

This fixture and every identifier in it are synthetic. This is the real command and complete packet output from the included missing-ledger scenario:

```console
$ node scripts/verify-fixture.mjs fixtures/processor-success-ledger-missing
{
  "schemaVersion": "1.0.0",
  "generatedAt": "2026-07-13T22:55:19.253Z",
  "verifierMode": "READ_ONLY",
  "source": {
    "kind": "SYSTEM_STATE_SNAPSHOT",
    "location": "fixtures/processor-success-ledger-missing",
    "synthetic": true,
    "observedAt": "2026-07-13T12:05:00.000Z"
  },
  "claim": {
    "paymentId": "pay_syn_missing_ledger_001",
    "outcome": "SETTLED",
    "amountMinor": 2500,
    "currency": "USD"
  },
  "evidence": {
    "processor": {
      "status": "PASS",
      "paymentId": "pay_syn_missing_ledger_001",
      "processorTransactionId": "proc_syn_002",
      "outcome": "SETTLED",
      "amountMinor": 2500,
      "currency": "USD"
    },
    "ledger": {
      "status": "MISMATCH",
      "entries": [],
      "balanceInvariant": {
        "balanced": false,
        "totalSignedMinor": 0,
        "byKind": [],
        "amountRepresented": false,
        "currencyConsistent": true,
        "allPosted": true,
        "allReferenceClaim": true
      }
    },
    "idempotency": {
      "status": "NOT_EVALUATED"
    },
    "reconciliation": {
      "status": "NOT_EVALUATED"
    },
    "compensatingAction": {
      "status": "NOT_EVALUATED",
      "actions": []
    }
  },
  "verdict": "MISMATCH",
  "halted": {
    "value": true,
    "at": "ledger",
    "reason": "no ledger entries support claimed outcome SETTLED"
  },
  "unverifiableReasons": []
}
$ echo $?
1
```

Exit `0` means `PROVED`, exit `1` means `MISMATCH`, and exit `2` means `UNVERIFIABLE` or invalid input. A mismatch halts evaluation immediately; later sections remain `NOT_EVALUATED` even if the snapshot contains them.

## Evidence-packet schema

The normative JSON Schema is [`schemas/evidence-packet.schema.json`](schemas/evidence-packet.schema.json). Each packet contains:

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

V1 ships no processor, database, or reconciliation integrations. Map real read APIs into one local state snapshot with the same shape as `fixtures/*/scenario.json`:

```js
const snapshot = {
  synthetic: false,
  observedAt: new Date().toISOString(),
  claim: { paymentId, outcome, amountMinor, currency },
  systems: {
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

The verifier assumes the snapshot is an honest, sufficiently fresh rendering of the four systems. It detects cross-system disagreement, missing evidence, unbalanced ledger entries, duplicate applied effects, and incomplete reconciliation. It fails closed when evidence is missing and fails fast when evidence contradicts the claim.

The verifier does not authenticate a snapshot, defeat a compromised adapter, establish database isolation, or protect against all sources colluding on the same false state. Operators should query independently authorized read replicas or APIs, include stable source record IDs, record observation time, and protect packet integrity in their own audit system.

Payment evidence can be sensitive. Never place API keys, authorization headers, PANs, bank details, customer names, email addresses, or raw provider payloads in a snapshot. Use opaque payment and entry identifiers, integer minor units, least-privilege read credentials, encrypted temporary storage, restrictive file permissions, bounded retention, and access logging. Synthetic fixtures are clearly marked and contain no customer data.

## WHAT IT DOES NOT PROVE

`settlement-proof` does not prove that:

- the customer authorized the payment or received the goods or service;
- the merchant, beneficiary, tax treatment, fee model, exchange rate, or business decision was correct;
- funds are irrevocable, withdrawable, or immune from later disputes, chargebacks, reversals, or scheme action;
- an upstream bank, card network, blockchain, or processor is solvent or truthful;
- adapters queried the correct tenant, environment, point in time, or authentic records;
- the ledger chart of accounts or accounting policy is correctly designed;
- the payment flow is compliant with PCI DSS, AML, sanctions, consumer-protection, tax, or other obligations;
- these synthetic tests establish behavior in any production environment.

The packet proves only the bounded agreement encoded by the v1 checks over the supplied snapshot.

## Test matrix

All scenarios below are synthetic.

| Fixture | Expected verdict | Evidence exercised |
| --- | --- | --- |
| `settled` | `PROVED` | Processor, balanced posted ledger, one applied effect, matched reconciliation, no compensation |
| `processor-success-ledger-missing` | `MISMATCH` | Processor passes, ledger is empty, verifier halts before later systems |
| `duplicate-webhook` | `PROVED` | Two attempts, one applied effect, one suppressed duplicate, one balanced posting set |
| `reversal-not-reconciled` | `UNVERIFIABLE` | Processor and reversal ledger agree, reconciliation remains pending, compensation is observed |

Run the dependency-free suite:

```sh
node --test tests/
```

## Clean-room + attribution statement

This implementation was written clean-room for `settlement-proof` from the project specification and public concepts listed in [`ATTRIBUTION.md`](ATTRIBUTION.md). It extends Shakhzod's own `airlocks` doctrine to payment state. HumanLayer's 12-factor-agents work receives concept credit only: no CC BY-SA prose, code, images, examples, or distinctive expression were reused. The only verbatim third-party text is the CC0 1.0 legalcode in `LICENSE`, fetched from Creative Commons as required for the license.

Your agent says the payment succeeded. settlement-proof asks the processor, ledger, idempotency store and reconciliation job — and blocks done until they agree.

## Terminology & prior art
This pattern is known in the field as [transaction reconciliation](https://www.moderntreasury.com/learn/what-is-transaction-reconciliation), related to [idempotent request handling](https://stripe.com/blog/idempotency).
This implementation cross-checks processor, ledger, idempotency, and settlement records before accepting a payment claim.
