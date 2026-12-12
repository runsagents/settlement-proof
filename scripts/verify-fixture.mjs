#!/usr/bin/env node

import { readFile, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { allocation, matchesPosting } from "../docs/lib/money.js";

const NOT_EVALUATED = Object.freeze({ status: "NOT_EVALUATED" });

function requiredClaim(fixture) {
  const claim = fixture?.claim;
  if (!claim || typeof claim !== "object") {
    throw new Error("fixture.claim must be an object");
  }

  for (const field of ["paymentId", "outcome", "currency"]) {
    if (typeof claim[field] !== "string" || claim[field].length === 0) {
      throw new Error(`fixture.claim.${field} must be a non-empty string`);
    }
  }
  if (!Number.isSafeInteger(claim.amountMinor) || claim.amountMinor < 0) {
    throw new Error("fixture.claim.amountMinor must be a non-negative safe integer");
  }

  if (!["SETTLED", "REVERSED"].includes(claim.outcome)) {
    throw new Error("Supported outcomes are SETTLED and REVERSED");
  }

  return {
    paymentId: claim.paymentId,
    outcome: claim.outcome,
    amountMinor: claim.amountMinor,
    currency: claim.currency
  };
}

function notEvaluatedEvidence() {
  return {
    processor: { ...NOT_EVALUATED },
    ledger: { ...NOT_EVALUATED, entries: [], balanceInvariant: null },
    idempotency: { ...NOT_EVALUATED },
    reconciliation: { ...NOT_EVALUATED },
    compensatingAction: { ...NOT_EVALUATED, actions: [] }
  };
}

function mismatch(packet, at, reason) {
  packet.verdict = "MISMATCH";
  packet.halted = { value: true, at, reason };
  return packet;
}

function markUnverifiable(packet, reason) {
  packet.unverifiableReasons.push(reason);
}

export function verifyEvidence(fixture, source = "in-memory") {
  const claim = requiredClaim(fixture);
  const packet = {
    schemaVersion: "1.0.0",
    generatedAt: new Date().toISOString(),
    verifierMode: "READ_ONLY",
    source: {
      kind: "SYSTEM_STATE_SNAPSHOT",
      location: source,
      synthetic: fixture.synthetic === true,
      observedAt: typeof fixture.observedAt === "string" ? fixture.observedAt : null
    },
    claim,
    evidence: notEvaluatedEvidence(),
    verdict: "UNVERIFIABLE",
    halted: { value: false, at: null, reason: null },
    unverifiableReasons: []
  };

  const processor = fixture.systems?.processor;
  if (!processor || typeof processor !== "object") {
    packet.evidence.processor = { status: "UNVERIFIABLE" };
    markUnverifiable(packet, "processor state is unavailable");
  } else {
    packet.evidence.processor = {
      status: "PASS",
      paymentId: processor.paymentId ?? null,
      processorTransactionId: processor.processorTransactionId ?? null,
      outcome: processor.outcome ?? null,
      amountMinor: processor.amountMinor ?? null,
      currency: processor.currency ?? null
    };

    if (processor.paymentId !== claim.paymentId) {
      packet.evidence.processor.status = "MISMATCH";
      return mismatch(packet, "processor", "processor paymentId does not match the claim");
    }
    if (processor.outcome !== claim.outcome) {
      packet.evidence.processor.status = "MISMATCH";
      return mismatch(packet, "processor", "processor outcome does not match the claim");
    }
    if (processor.amountMinor !== claim.amountMinor || processor.currency !== claim.currency) {
      packet.evidence.processor.status = "MISMATCH";
      return mismatch(packet, "processor", "processor amount or currency does not match the claim");
    }
    if (typeof processor.processorTransactionId !== "string" || processor.processorTransactionId.length === 0) {
      packet.evidence.processor.status = "UNVERIFIABLE";
      markUnverifiable(packet, "processor transaction identifier is unavailable");
    }
  }

  const ledger = fixture.systems?.ledger;
  if (!ledger || !Array.isArray(ledger.entries)) {
    packet.evidence.ledger = { status: "UNVERIFIABLE", entries: [], balanceInvariant: null };
    markUnverifiable(packet, "ledger entries are unavailable");
  } else {
    const entries = ledger.entries.map((entry) => ({
      entryId: entry.entryId ?? null,
      paymentId: entry.paymentId ?? null,
      account: entry.account ?? null,
      kind: entry.kind ?? null,
      status: entry.status ?? null,
      amountSignedMinor: entry.amountSignedMinor ?? null,
      currency: entry.currency ?? null
    }));
    const numericAmounts = entries.every((entry) => Number.isSafeInteger(entry.amountSignedMinor));
    const totalSignedMinor = numericAmounts
      ? entries.reduce((total, entry) => total + entry.amountSignedMinor, 0)
      : null;
    // Repeating a whole set of entries keeps its net balance at zero.
    // Compare the gross postings on each side, separately for a reversal.
    const totalsByKind = new Map();
    if (numericAmounts) {
      for (const entry of entries) {
        const key = entry.kind ?? "UNKNOWN";
        const sides = totalsByKind.get(key) ?? { positive: 0, negative: 0 };
        if (entry.amountSignedMinor > 0) sides.positive += entry.amountSignedMinor;
        else sides.negative -= entry.amountSignedMinor;
        totalsByKind.set(key, sides);
      }
    }
    const byKind = [...totalsByKind].map(([kind, { positive, negative }]) => ({
      kind,
      totalSignedMinor: positive - negative,
      balanced: positive === negative
    }));
    const grossMatches = [...totalsByKind.values()].every(
      ({ positive, negative }) => positive === claim.amountMinor && negative === claim.amountMinor
    );
    const requiredKind = claim.outcome === "REVERSED" ? "REVERSAL" : "SETTLEMENT";
    const invariant = {
      balanced:
        entries.length > 0 &&
        numericAmounts &&
        totalSignedMinor === 0 &&
        byKind.every((group) => group.balanced),
      totalSignedMinor,
      byKind,
      amountRepresented: grossMatches && entries.some(
        (entry) =>
          entry.kind === requiredKind &&
          Number.isSafeInteger(entry.amountSignedMinor) &&
          Math.abs(entry.amountSignedMinor) === claim.amountMinor
      ),
      currencyConsistent: entries.every((entry) => entry.currency === claim.currency),
      allPosted: entries.every((entry) => entry.status === "POSTED"),
      allReferenceClaim: entries.every((entry) => entry.paymentId === claim.paymentId)
    };
    packet.evidence.ledger = { status: "PASS", entries, balanceInvariant: invariant };

    if (entries.length === 0) {
      packet.evidence.ledger.status = "MISMATCH";
      return mismatch(packet, "ledger", `no ledger entries support claimed outcome ${claim.outcome}`);
    }
    if (!invariant.balanced) {
      packet.evidence.ledger.status = "MISMATCH";
      return mismatch(packet, "ledger", "ledger entries fail the zero-sum balance invariant");
    }
    const ids = new Set();
    let missingId = false;
    for (const { entryId, kind } of entries) {
      if (kind !== requiredKind && !(claim.outcome === "REVERSED" && kind === "SETTLEMENT")) {
        packet.evidence.ledger.status = "MISMATCH";
        return mismatch(packet, "ledger", "unexpected posting type for claimed outcome");
      }
      if (typeof entryId !== "string" || !entryId.trim()) {
        missingId = true;
      } else if (ids.has(entryId)) {
        packet.evidence.ledger.status = "MISMATCH";
        return mismatch(packet, "ledger", "duplicate ledger entry identifier");
      } else {
        ids.add(entryId);
      }
    }
    if (!grossMatches) {
      packet.evidence.ledger.status = "MISMATCH";
      return mismatch(packet, "ledger", "gross postings per type do not match the payment amount");
    }
    if (missingId) {
      packet.evidence.ledger.status = "UNVERIFIABLE";
      markUnverifiable(packet, "ledger entry identifier is unavailable");
    }
    const expected = allocation(claim.amountMinor, fixture.systems?.agreement?.feeBps);
    if (!expected) {
      packet.evidence.ledger.status = "UNVERIFIABLE";
      markUnverifiable(packet, "valid agreement fee in basis points is required");
    } else if (byKind.some(({ kind }) => !matchesPosting(
      entries.filter(entry => entry.kind === kind), expected, kind === "REVERSAL"
    ))) {
      packet.evidence.ledger.status = "MISMATCH";
      return mismatch(packet, "ledger", "merchant and fee postings do not match the agreement");
    }
    if (!invariant.amountRepresented) {
      packet.evidence.ledger.status = "MISMATCH";
      return mismatch(packet, "ledger", "ledger entries do not represent the claimed amount");
    }
    if (!invariant.currencyConsistent || !invariant.allPosted || !invariant.allReferenceClaim) {
      packet.evidence.ledger.status = "MISMATCH";
      return mismatch(packet, "ledger", "ledger entry state does not match the claim");
    }
    if (!entries.some((entry) => entry.kind === requiredKind)) {
      packet.evidence.ledger.status = "MISMATCH";
      return mismatch(packet, "ledger", `ledger has no ${requiredKind} entries for claimed outcome ${claim.outcome}`);
    }
  }

  const idempotency = fixture.systems?.idempotency;
  if (!idempotency || typeof idempotency !== "object") {
    packet.evidence.idempotency = { status: "UNVERIFIABLE" };
    markUnverifiable(packet, "idempotency state is unavailable");
  } else {
    packet.evidence.idempotency = {
      status: "PASS",
      key: idempotency.key ?? null,
      attempts: idempotency.attempts ?? null,
      appliedEffects: idempotency.appliedEffects ?? null,
      duplicatesSuppressed: idempotency.duplicatesSuppressed ?? null,
      lastResult: idempotency.lastResult ?? null
    };

    if (
      !Number.isSafeInteger(idempotency.attempts) ||
      !Number.isSafeInteger(idempotency.appliedEffects) ||
      !Number.isSafeInteger(idempotency.duplicatesSuppressed)
    ) {
      packet.evidence.idempotency.status = "UNVERIFIABLE";
      markUnverifiable(packet, "idempotency counters are unavailable");
    } else if (idempotency.attempts < 1 || idempotency.appliedEffects !== 1) {
      packet.evidence.idempotency.status = "MISMATCH";
      return mismatch(packet, "idempotency", "idempotency state does not show exactly one applied effect");
    } else if (idempotency.duplicatesSuppressed !== Math.max(0, idempotency.attempts - 1)) {
      packet.evidence.idempotency.status = "MISMATCH";
      return mismatch(packet, "idempotency", "retry accounting does not explain every duplicate attempt");
    }
  }

  const reconciliation = fixture.systems?.reconciliation;
  if (!reconciliation || typeof reconciliation !== "object") {
    packet.evidence.reconciliation = { status: "UNVERIFIABLE" };
    markUnverifiable(packet, "reconciliation result is unavailable");
  } else {
    packet.evidence.reconciliation = {
      status: "PASS",
      jobRunId: reconciliation.jobRunId ?? null,
      result: reconciliation.result ?? null,
      paymentId: reconciliation.paymentId ?? null,
      outcome: reconciliation.outcome ?? null,
      amountMinor: reconciliation.amountMinor ?? null,
      currency: reconciliation.currency ?? null
    };

    if (["PENDING", "NOT_RUN"].includes(reconciliation.result)) {
      packet.evidence.reconciliation.status = "UNVERIFIABLE";
      markUnverifiable(packet, `reconciliation is ${reconciliation.result}`);
    } else if (reconciliation.result === "MISMATCH") {
      packet.evidence.reconciliation.status = "MISMATCH";
      return mismatch(packet, "reconciliation", "reconciliation job reports a mismatch");
    } else if (
      reconciliation.result !== "MATCHED" ||
      reconciliation.paymentId !== claim.paymentId ||
      reconciliation.outcome !== claim.outcome ||
      reconciliation.amountMinor !== claim.amountMinor ||
      reconciliation.currency !== claim.currency
    ) {
      packet.evidence.reconciliation.status = "MISMATCH";
      return mismatch(packet, "reconciliation", "reconciliation result does not match the claim");
    }
  }

  const compensatingActions = fixture.systems?.compensatingActions;
  if (!Array.isArray(compensatingActions)) {
    packet.evidence.compensatingAction = { status: "UNVERIFIABLE", actions: [] };
    markUnverifiable(packet, "compensating-action state is unavailable");
  } else {
    packet.evidence.compensatingAction = {
      status: "PASS",
      actions: compensatingActions.map((action) => ({
        type: action.type ?? null,
        status: action.status ?? null,
        reference: action.reference ?? null
      }))
    };
  }

  packet.verdict = packet.unverifiableReasons.length === 0 ? "PROVED" : "UNVERIFIABLE";
  return packet;
}

async function resolveFixturePath(inputPath) {
  const absolute = resolve(inputPath);
  const info = await stat(absolute);
  return info.isDirectory() ? resolve(absolute, "scenario.json") : absolute;
}

export async function verifyFixtureFile(inputPath) {
  const fixturePath = await resolveFixturePath(inputPath);
  const fixture = JSON.parse(await readFile(fixturePath, "utf8"));
  return verifyEvidence(fixture, inputPath);
}

async function main() {
  const inputPath = process.argv[2];
  if (!inputPath || process.argv.length > 3) {
    console.error("Usage: node scripts/verify-fixture.mjs <fixture-directory-or-scenario.json>");
    process.exitCode = 2;
    return;
  }

  try {
    const packet = await verifyFixtureFile(inputPath);
    process.stdout.write(`${JSON.stringify(packet, null, 2)}\n`);
    process.exitCode = packet.verdict === "PROVED" ? 0 : packet.verdict === "MISMATCH" ? 1 : 2;
  } catch (error) {
    console.error(`UNVERIFIABLE: ${error.message}`);
    process.exitCode = 2;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await main();
}
