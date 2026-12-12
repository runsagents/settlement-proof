import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { allCases, cases, controls, readSource, sources, withChange } from "../docs/lib/cases.js";
import { decision, rules } from "../docs/lib/checks.js";
import { allocation } from "../docs/lib/money.js";
import { evaluate, expected } from "../docs/lib/evaluation.js";
import { fingerprint, investigate, makeProvider } from "../scripts/investigate.mjs";
import { verifyEvidence } from "../scripts/verify-fixture.mjs";

const json = async (path) => JSON.parse(await readFile(new URL(path, import.meta.url), "utf8"));
const fixture = () => json("../fixtures/settled/scenario.json");

for (const example of allCases) {
  test("merchant case " + example.ticket.id + " returns " + expected[example.ticket.id], () => {
    const before = structuredClone(example);
    const { records, result } = rules(example);
    assert.equal(result.code, expected[example.ticket.id]);
    assert.equal(Object.keys(records).length, example.ticket.order ? 4 : 0);
    assert.deepEqual(example, before);
    assert.doesNotMatch(result.reply, /BEN-|JRN-|AGR-|BNK-|PAY-|TR-/);
  });
}

test("a percentage fee rounds once, half up, even for large payments", () => {
  assert.deepEqual(allocation(1050, 300), { gross: 1050, fee: 32, net: 1018 });
  assert.deepEqual(allocation(1049, 300), { gross: 1049, fee: 31, net: 1018 });
  assert.equal(allocation(Number.MAX_SAFE_INTEGER, 5000).fee, 4503599627370496);
  for (const invalid of [-1, 10000, null, 0.2]) assert.equal(allocation(100, invalid), null);
});

test("the original snapshot check rejects a swapped $97 merchant credit and $3 fee", async () => {
  const snapshot = await fixture();
  const [, merchant, fee] = snapshot.systems.ledger.entries;
  merchant.amountSignedMinor = 300;
  fee.amountSignedMinor = 9700;
  const p = verifyEvidence(snapshot);
  assert.equal(p.verdict, "MISMATCH");
  assert.match(p.halted.reason, /agreement/);
  assert.equal(p.evidence.ledger.balanceInvariant.balanced, true);
});

test("a missing fee schedule prevents a positive snapshot verdict", async () => {
  const snapshot = await fixture();
  delete snapshot.systems.agreement;
  assert.equal(verifyEvidence(snapshot).verdict, "UNVERIFIABLE");
});

test("a full reversal must undo the fee as well as the amount", async () => {
  const snapshot = await json("../fixtures/reversal-not-reconciled/scenario.json");
  snapshot.systems.reconciliation.result = "MATCHED";
  const entries = snapshot.systems.ledger.entries;
  entries[4].amountSignedMinor += 1;
  entries[5].amountSignedMinor -= 1;
  assert.equal(verifyEvidence(snapshot).verdict, "MISMATCH");
});

test("no bank confirmation without all four records and properly linked identifiers", () => {
  const { ticket, records } = controls[0];
  for (const key of Object.keys(sources)) {
    assert.equal(decision(ticket, { ...records, [key]: null }).code, "UNKNOWN");
    for (const field of ["merchantId", "currency"]) {
      const bad = structuredClone(records);
      bad[key][field] = "other";
      assert.equal(decision(ticket, bad).code, "CONFLICT");
    }
  }
  for (const field of ["beneficiary", "transferId", "order", "payment", "amount"]) {
    const bad = structuredClone(records);
    bad.bank[field] = field === "amount" ? 5 : "other";
    assert.equal(decision(ticket, bad).code, "CONFLICT");
  }
});

test("a missing order blocks even a plausible matching record", () => {
  assert.throws(() => readSource(controls[1], "bank"), /outside/);
  assert.equal(rules(withChange(controls[1], "variant")).result.code, "CREDITED");
});

test("reject a record from another merchant before returning it to the model", () => {
  const example = structuredClone(cases[0]);
  example.records.bank.merchantId = "other";
  assert.throws(() => readSource(example, "bank"), /outside/);
  assert.throws(() => readSource(example, "sendMoney"), /Unknown/);
});

test("unexpected journal structures fail closed", () => {
  const { ticket, records } = controls[0];
  for (const change of [
    (lines) => {
      lines[2].id = lines[1].id;
    },
    (lines) => {
      lines[1].amountSignedMinor += 1;
    },
    (lines) => {
      lines[1].account = "unrecognised";
    },
    (lines) => {
      lines.push({ id: "spurious", account: "fee_revenue", amountSignedMinor: 0 });
    },
  ]) {
    const bad = structuredClone(records);
    change(bad.ledger.lines);
    assert.notEqual(decision(ticket, bad).code, "CREDITED");
  }
});

test("what-if inputs stay isolated and re-run checks from scratch", () => {
  for (const example of cases) {
    assert.equal(rules(withChange(example, "missing")).result.code, "UNKNOWN");
    assert.notEqual(rules(withChange(example, "variant")).result.code, expected[example.ticket.id]);
    assert.equal(rules(example).result.code, expected[example.ticket.id]);
  }
  assert.notEqual(rules(withChange(cases[0], "split")).result.code, "CREDITED");
});

test("a wrong model claim cannot select a confirmation reply", async () => {
  const order = ["bank", "ledger", "agreement", "processor", "CREDITED"];
  const provider = {
    model: "stub",
    choose(_, input, options) {
      assert.deepEqual(
        Object.keys(input.records),
        order.slice(0, options.length > 4 ? 4 : 4 - options.length),
      );
      return { action: order[Object.keys(input.records).length] };
    },
  };
  const run = await investigate(cases[0], provider);
  assert.equal(run.suggestion, "CREDITED");
  assert.equal(run.verified, "REJECTED");
  assert.match(rules(cases[0]).result.reply, /bank rejected/i);
});

test("unknown, mutation and repeated actions are never executed", async () => {
  for (const action of ["retry_payout", "__proto__", "processor"]) {
    await assert.rejects(investigate(cases[0], { choose: () => ({ action }) }), /Out-of-scope/);
  }
});

test("the model sees no source records for a missing reference", async () => {
  const run = await investigate(controls[1], {
    choose(_, input) {
      assert.deepEqual(input.records, {});
      return { action: "CREDITED" };
    },
  });
  assert.equal(run.verified, "ASK");
  assert.equal(run.steps.length, 1);
});

test("hosted mode is explicit and only accepts structured responses", async () => {
  assert.throws(() => makeProvider("openai", null, {}), /OPENAI/);
  const fake = async (url, req) => {
    assert.equal(url, "https://api.openai.com/v1/responses");
    const body = JSON.parse(req.body);
    assert.equal(body.store, false);
    assert.equal(body.text.format.strict, true);
    assert.deepEqual(body.text.format.schema.properties.action.enum, ["bank"]);
    return {
      ok: true,
      json: async () => ({
        output: [{ type: "message", content: [{ type: "output_text", text: '{"action":"bank"}' }] }],
        usage: { input_tokens: 50, output_tokens: 10 },
      }),
    };
  };
  const provider = makeProvider("openai", fake, { OPENAI_MODEL: "mock", OPENAI_API_KEY: "example" });
  assert.deepEqual(await provider.choose("test", {}, ["bank"]), {
    action: "bank",
    tokensIn: 50,
    tokensOut: 10,
  });
});

test("the recorded evaluation matches the published tickets and query permissions", async () => {
  const replay = await json("../docs/replay.json");
  assert.equal(replay.runs.length, allCases.length);
  for (const item of allCases) {
    const rec = replay.runs.find((r) => r.id === item.ticket.id);
    assert.equal(rec.inputHash, fingerprint(item));
    assert.equal(rec.steps.at(-1).action, rec.suggestion);
    assert.equal(rec.baseline, rules(item).result.code);
    assert.equal(rec.verified, rec.baseline);
    assert.deepEqual(
      rec.steps
        .slice(0, -1)
        .map((s) => s.action)
        .sort(),
      item.ticket.order ? Object.keys(sources).sort() : [],
    );
    for (const s of rec.steps) assert.ok(s.ms >= 0 && s.tokensIn > 0 && s.tokensOut > 0);
  }
  const stats = evaluate(replay.runs);
  assert.equal(stats.rules.correct, 8);
  assert.equal(stats.guarded.unsupportedCredits, 0);
  assert.equal(stats.rules.modelCalls, 0);
});
