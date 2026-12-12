# Settlement Proof

A customer asks an AI assistant whether a $100 payment went through. The processor says yes. The books balance. The merchant was credited twice.

I built this experiment to explore a question from my work in payments and AI. **What evidence should an assistant need before it tells someone their money arrived?**

The verifier reads a snapshot, checks four sets of records and explains its verdict. It has no payment credentials and cannot move money. All examples use synthetic data.

## Try it

With Node.js 18 or later, run the following from the repository root. No dependencies or API keys are required.

```sh
npm run demo
npm test
```

| Example | What happened | Verdict |
| --- | --- | --- |
| [settled](fixtures/settled/scenario.json) | One $100 payment, one $97 merchant credit and a $3 fee | `PROVED` |
| [duplicate-ledger-posting](fixtures/duplicate-ledger-posting/scenario.json) | The ledger posted that same payment twice | `MISMATCH` |
| [duplicate-webhook](fixtures/duplicate-webhook/scenario.json) | The processor sent two notifications. Only one affected the ledger. | `PROVED` |
| [processor-success-ledger-missing](fixtures/processor-success-ledger-missing/scenario.json) | The processor reports success, but there are no ledger entries | `MISMATCH` |
| [reversal-not-reconciled](fixtures/reversal-not-reconciled/scenario.json) | The reversal is recorded, but reconciliation is pending | `UNVERIFIABLE` |

### Why a balanced ledger can be wrong

The first verifier checked that the entries summed to zero and one entry matched the payment amount. Posting **every line twice** still passed both checks.

| Ledger account | One posting | Two postings |
| --- | ---: | ---: |
| Processor clearing | −$100 | −$200 |
| Merchant payable | +$97 | +$194 |
| Fee revenue | +$3 | +$6 |
| **Net** | **$0** | **$0** |

The verifier now checks the total on each side against the single $100 claim. It checks settlements and reversals separately. [Run the regression tests](tests/evidence-packets.test.mjs) or inspect the failure directly.

```sh
node scripts/verify-fixture.mjs fixtures/duplicate-ledger-posting
```

This command intentionally exits with code 1. The JSON report identifies the ledger as the first mismatch. An assistant can flag the discrepancy for review without retrying the payment.

## What the checks cover

1. **Processor.** Check the transaction identifier and compare payment ID, outcome, amount and currency.
2. **Ledger.** Check posted entries, distinct entry IDs, currency, payment references, balanced debits and credits, and the gross amount by posting type.
3. **Duplicate handling.** Check that the reported counts show one applied effect and explain each additional attempt.
4. **Reconciliation.** Check that a completed reconciliation matched the same payment, outcome, amount and currency.

The verifier records compensating actions separately. It stops at the first contradiction. Later checks remain `NOT_EVALUATED`.

| Exit | Meaning |
| --- | --- |
| 0 | `PROVED` · The supplied records passed the implemented checks. |
| 1 | `MISMATCH` · At least one record contradicts the claim. |
| 2 | `UNVERIFIABLE` or invalid input · The assistant cannot confirm the outcome. |

## Limitations

This prototype covers a single full settlement or reversal. It assumes a posting with the full amount on one side and permits splits on the other. Partial reversals, multiple captures and currency conversion are outside its scope.

The caller supplies the snapshot. No live bank or processor integrations are included. A passing result cannot establish the source's authenticity, the correct beneficiary, customer authorisation, compliance or finality of funds. Keep credentials, personal data and raw processor payloads out of examples.

## Implementation

[Verifier](scripts/verify-fixture.mjs) · [JSON schema](schemas/evidence-packet.schema.json) · [Input and privacy guide](docs/snapshots.md) · [Agent instructions](SKILL.md)

I first explored this verification pattern with [Airlocks](examples/airlocks), a deployment check. Its demo shows why finding the word “success” in an error log tells you little about which build went live.

[Attribution](ATTRIBUTION.md) · [CC0](LICENSE)
