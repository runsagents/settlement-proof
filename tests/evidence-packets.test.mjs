import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

import { verifyEvidence, verifyFixtureFile } from "../scripts/verify-fixture.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

async function fixture(name) {
  return JSON.parse(await readFile(resolve(root, "fixtures", name, "scenario.json"), "utf8"));
}

test("synthetic settled payment is proved", async () => {
  const packet = await verifyFixtureFile(resolve(root, "fixtures/settled"));

  assert.equal(packet.verdict, "PROVED");
  assert.equal(packet.verifierMode, "READ_ONLY");
  assert.equal(packet.source.synthetic, true);
  assert.equal(packet.evidence.processor.status, "PASS");
  assert.equal(packet.evidence.ledger.balanceInvariant.balanced, true);
  assert.equal(packet.evidence.ledger.balanceInvariant.amountRepresented, true);
  assert.deepEqual(packet.evidence.ledger.balanceInvariant.byKind, [
    { kind: "SETTLEMENT", totalSignedMinor: 0, balanced: true }
  ]);
  assert.equal(packet.evidence.idempotency.appliedEffects, 1);
  assert.equal(packet.evidence.reconciliation.result, "MATCHED");
  assert.deepEqual(packet.evidence.compensatingAction.actions, []);
});

test("synthetic processor success with no ledger entries halts at the mismatch", async () => {
  const packet = await verifyFixtureFile(resolve(root, "fixtures/processor-success-ledger-missing"));

  assert.equal(packet.verdict, "MISMATCH");
  assert.deepEqual(packet.halted, {
    value: true,
    at: "ledger",
    reason: "no ledger entries support claimed outcome SETTLED"
  });
  assert.equal(packet.evidence.processor.status, "PASS");
  assert.equal(packet.evidence.ledger.status, "MISMATCH");
  assert.equal(packet.evidence.idempotency.status, "NOT_EVALUATED");
  assert.equal(packet.evidence.reconciliation.status, "NOT_EVALUATED");
  assert.equal(packet.evidence.compensatingAction.status, "NOT_EVALUATED");
});

test("synthetic duplicate webhook is proved only when one effect was applied", async () => {
  const packet = await verifyFixtureFile(resolve(root, "fixtures/duplicate-webhook"));

  assert.equal(packet.verdict, "PROVED");
  assert.equal(packet.evidence.idempotency.attempts, 2);
  assert.equal(packet.evidence.idempotency.appliedEffects, 1);
  assert.equal(packet.evidence.idempotency.duplicatesSuppressed, 1);
  assert.equal(packet.evidence.ledger.entries.length, 3);
});

test("synthetic unreconciled reversal is unverifiable and records the observed compensation", async () => {
  const packet = await verifyFixtureFile(resolve(root, "fixtures/reversal-not-reconciled"));

  assert.equal(packet.verdict, "UNVERIFIABLE");
  assert.equal(packet.halted.value, false);
  assert.equal(packet.evidence.reconciliation.status, "UNVERIFIABLE");
  assert.match(packet.unverifiableReasons[0], /reconciliation is PENDING/);
  assert.deepEqual(packet.evidence.compensatingAction.actions, [
    { type: "REVERSAL_LEDGER_POST", status: "COMPLETED", reference: "comp_syn_001" }
  ]);
});

test("verifier does not mutate its input state", async () => {
  const input = await fixture("settled");
  const before = JSON.stringify(input);

  verifyEvidence(input, "mutation-check");

  assert.equal(JSON.stringify(input), before);
});

test("CLI emits a packet and exit code 1 for mismatch", () => {
  const result = spawnSync(
    process.execPath,
    ["scripts/verify-fixture.mjs", "fixtures/processor-success-ledger-missing"],
    { cwd: root, encoding: "utf8" }
  );

  assert.equal(result.status, 1);
  assert.equal(result.stderr, "");
  const packet = JSON.parse(result.stdout);
  assert.equal(packet.verdict, "MISMATCH");
  assert.equal(packet.halted.at, "ledger");
});

test("schema and every fixture are valid JSON with the v1 contract markers", async () => {
  const schema = JSON.parse(
    await readFile(resolve(root, "schemas/evidence-packet.schema.json"), "utf8")
  );
  assert.equal(schema.$schema, "https://json-schema.org/draft/2020-12/schema");
  assert.deepEqual(schema.properties.verdict.enum, ["PROVED", "MISMATCH", "UNVERIFIABLE"]);
  assert.equal(schema.properties.verifierMode.const, "READ_ONLY");

  for (const name of [
    "settled",
    "processor-success-ledger-missing",
    "duplicate-webhook",
    "reversal-not-reconciled"
  ]) {
    const scenario = await fixture(name);
    assert.equal(scenario.synthetic, true, `${name} must be labeled synthetic`);
    assert.match(scenario.scenario, /^Synthetic /);
  }
});

test("artifact layout, README convention, skill triggers, and no-placeholder rule hold", async () => {
  const requiredPaths = [
    "README.md",
    "SKILL.md",
    "CHANGELOG.md",
    "ATTRIBUTION.md",
    "LICENSE",
    "package.json",
    "schemas/evidence-packet.schema.json",
    "scripts/verify-fixture.mjs",
    "fixtures/settled/scenario.json",
    "fixtures/processor-success-ledger-missing/scenario.json",
    "fixtures/duplicate-webhook/scenario.json",
    "fixtures/reversal-not-reconciled/scenario.json",
    "tests/evidence-packets.test.mjs"
  ];
  await Promise.all(requiredPaths.map((path) => access(resolve(root, path))));

  const readme = await readFile(resolve(root, "README.md"), "utf8");
  const headings = [
    "## The processor said success. The ledger disagreed.",
    "## The four systems that must agree",
    "## Install",
    "## One failing synthetic walkthrough",
    "## Evidence-packet schema",
    "## Adapter contract for real systems",
    "## Threat model & privacy",
    "## WHAT IT DOES NOT PROVE",
    "## Test matrix",
    "## Clean-room + attribution statement"
  ];
  let previous = -1;
  for (const heading of headings) {
    const current = readme.indexOf(heading);
    assert.ok(current > previous, `${heading} must appear in convention order`);
    previous = current;
  }
  assert.equal(
    readme.trimEnd().split("\n").at(-1),
    "Your agent says the payment succeeded. settlement-proof asks the processor, ledger, idempotency store and reconciliation job — and blocks done until they agree."
  );

  const skill = await readFile(resolve(root, "SKILL.md"), "utf8");
  assert.match(skill, /^---\nname: settlement-proof\ndescription: .+\n---\n/);
  for (const trigger of ["prove payment settled", "ledger mismatch", "duplicate webhook"]) {
    assert.ok(skill.includes(trigger), `skill description must include ${trigger}`);
  }

  const inspected = await Promise.all(
    requiredPaths.map(async (path) => [path, await readFile(resolve(root, path), "utf8")])
  );
  const forbiddenMarkers = [["TO", "DO"].join(""), ["production", "tested"].join("-")];
  for (const [path, contents] of inspected) {
    for (const marker of forbiddenMarkers) {
      assert.equal(contents.includes(marker), false, `${path} contains forbidden marker ${marker}`);
    }
  }
});
