import { fileURLToPath } from "node:url";
import { verifyFixtureFile } from "./verify-fixture.mjs";

const cases = [
  ["settled", "One posting"],
  ["duplicate-ledger-posting", "Two postings for one payment"],
  ["duplicate-webhook", "Duplicate notification suppressed"],
  ["processor-success-ledger-missing", "Missing ledger entries"],
  ["reversal-not-reconciled", "Pending reconciliation"]
];

console.log("Synthetic examples · read-only · no live payment access\n");
for (const [name, description] of cases) {
  const path = fileURLToPath(new URL("../fixtures/" + name + "/", import.meta.url));
  const report = await verifyFixtureFile(path);
  console.log(report.verdict.padEnd(14) + description);
  const detail = report.halted.reason ?? report.unverifiableReasons.join(", ");
  if (detail) console.log("              " + detail);
}
