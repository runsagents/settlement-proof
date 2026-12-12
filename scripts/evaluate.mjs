import { writeFile } from "node:fs/promises";
import { investigate, makeProvider } from "./investigate.mjs";
import { allCases } from "../docs/lib/cases.js";
import { rules } from "../docs/lib/checks.js";
import { evaluate, expected } from "../docs/lib/evaluation.js";

const args = process.argv.slice(2);
const kind = args.find((a) => !a.startsWith("--")) ?? "rules";
const capture = args.includes("--record");
if (capture && kind !== "local") throw Error("Only the reference local run can replace the replay.");
const provider = kind === "rules" ? null : makeProvider(kind);
const runs = [];
for (const item of allCases) {
  const then = performance.now();
  const direct = rules(item).result.code;
  const rulesMs = performance.now() - then;
  const run = provider ? await investigate(item, provider) : { id: item.ticket.id, verified: direct };
  run.baseline = direct;
  run.rulesMs = Number(rulesMs.toFixed(3));
  if (run.verified !== direct) throw Error("Different final outcomes for the same evidence.");
  runs.push(run);
  console.log(
    run.id,
    "expected",
    expected[run.id],
    "rules",
    direct,
    ...(provider ? ["model", run.suggestion, "final", run.verified, run.durationMs + " ms"] : []),
  );
}
if (provider) {
  console.table(evaluate(runs));
  if (capture) {
    const capture = {
      model: provider.model,
      engine: "llama.cpp",
      recorded: new Date().toISOString(),
      runs,
    };
    await writeFile(
      new URL("../docs/replay.json", import.meta.url),
      JSON.stringify(capture, null, 2) + "\n",
    );
  }
}
if (runs.some((r) => r.verified !== expected[r.id])) process.exitCode = 1;
