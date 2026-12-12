# Airlocks

A build log contains the word “success”. It appears inside the error “success callback never received”. Which build can a user actually download?

This small example led to [Settlement Proof](../../README.md). Both compare an agent's claim with independently supplied records. Here the inputs are a deployment log and the version reported by a simulated store.

Run from this directory with Node.js 18 or newer.

```sh
npm run demo
npm test
```

A simple text search reports `DEPLOYED`. The checker reports `REFUTED` because the deploy failed and the store still reports the previous build.

[Runbook](SKILL.md) · [Example](examples/EXAMPLE.md) · [CC0](LICENSE)
