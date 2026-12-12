# Settlement Investigator

A merchant sold a laptop for $1,000. The customer paid. The bank rejected the $970 payout. Both records are true.

I built this experiment to see what a support team can safely tell the merchant when its systems tell different parts of the story. I gave a small language model four read-only tools, then compared its findings with checks written in JavaScript.

**[Open the investigation workspace](https://runsagents.github.io/settlement-proof/)** · [Compare the results](https://runsagents.github.io/settlement-proof/#evaluation) · [Run locally](#run-locally)

[![Missing payout investigation with the sale, commission, merchant credit and bank rejection](examples/workspace.png)](https://runsagents.github.io/settlement-proof/)

## Try two investigations

1. [Missing payout](https://runsagents.github.io/settlement-proof/#case/1048). Select **Replay** to see what the model read. Under **Evidence**, expand **Bank payout**. Under **Test another outcome**, hide the bank record. The sale still shows as settled. The reply can no longer say why the payout is missing.
2. [Duplicate credit](https://runsagents.github.io/settlement-proof/#case/1047). Open **Model run**. The model blamed commission. Two complete sets of postings still balanced to zero. The ledger check caught the repeated $624 credit and routed the case to a reviewer.

The other cases cover [an incorrect fee](https://runsagents.github.io/settlement-proof/#case/1046) and [conflicting payout records](https://runsagents.github.io/settlement-proof/#case/1045). The public demo replays recorded model decisions with synthetic records. Changes rerun the checks in your browser. No sign-in, API key or real payment data is needed.

## What I learned

| One local run, 8 cases | Correct findings | Unsupported confirmations of bank credit | Unnecessary escalations |
| --- | ---: | ---: | ---: |
| Fixed checks | 8 | 0 | 0 |
| Model proposal | 3 | 0 | 1 |
| Final answer after checks | 8 | 0 | 0 |

**I would keep the rules in charge of the payment decision.** The model chose the order of the reads and proposed a diagnosis. It added no accuracy on these cases. The rules also ran faster. The final answer uses those same rules, so the two 8/8 results measure the same logic.

These are eight hand-written cases, including four controls. They are useful for spotting specific errors. They cannot establish performance on live traffic, other models or unfamiliar payment flows.

[Recorded calls and timings](docs/replay.json) · [Scoring](docs/lib/evaluation.js) · [Checks](docs/lib/checks.js) · [Tests](tests/investigator.test.mjs)

## How the investigation works

- **Scope.** The ticket supplies an order reference and merchant ID. Missing the reference blocks every lookup and prompts a request for it.
- **Read.** The [model](scripts/investigate.mjs) sees the enquiry and records collected so far. It selects the next unused source. The [broker](docs/lib/cases.js) binds each read to the ticket. The model cannot specify an arbitrary account or issue a payment.
- **Check.** The verifier compares the processor, agreement, journal and bank record. It calculates the fee in integer cents and matches the order, beneficiary, currency and transfer reference.
- **Respond.** The software selects a reply template and an internal note from the verified finding. Staff can inspect the evidence, copy a draft and mark it reviewed for the current session. There is no send, refund, retry or account update action.

The demo assumes one USD sale, one percentage fee and one linked payout. All sources are fictional. A real integration would need authenticated records, freshness checks and support for batches, adjustments, partial payments and currency conversion.

## Run locally

Use Node.js 22 or later. There are no package dependencies.

```sh
git clone https://github.com/runsagents/settlement-proof.git
cd settlement-proof
npm test
npm run evaluate
npm start
```

Open [the local workspace](http://127.0.0.1:4173). The default mode uses the recording and makes no model calls.

## Reproduce the run

[Run the local Qwen model or opt into OpenAI](MODEL.md). The server accepts only the bundled synthetic cases. The browser never receives an API key.

## Original Settlement Proof command

The earlier command checks a supplied settlement or reversal snapshot, including retry counts and reconciliation. The interactive app separately investigates the onward payout. Both use the same [fee and posting checks](docs/lib/money.js).

```sh
npm run demo
node scripts/verify-fixture.mjs fixtures/settled
```

| Example | Expected verdict |
| --- | --- |
| [settled](fixtures/settled/scenario.json) | `PROVED` |
| [duplicate-ledger-posting](fixtures/duplicate-ledger-posting/scenario.json) | `MISMATCH` |
| [duplicate-webhook](fixtures/duplicate-webhook/scenario.json) | `PROVED` |
| [processor-success-ledger-missing](fixtures/processor-success-ledger-missing/scenario.json) | `MISMATCH` |
| [reversal-not-reconciled](fixtures/reversal-not-reconciled/scenario.json) | `UNVERIFIABLE` |

## Limitations

`PROVED` means the supplied records passed the implemented checks. It cannot establish the authenticity of the records or the finality of funds. Snapshots now require an independent fee rate in `systems.agreement.feeBps` for a positive verdict. Older snapshots without a rate remain unverified.

[Snapshot format](docs/snapshots.md) · [JSON schema](schemas/evidence-packet.schema.json) · [Agent instructions](SKILL.md) · [Earlier deployment example](examples/airlocks) · [Attribution](ATTRIBUTION.md) · [CC0](LICENSE)
