import { outcomes } from "./checks.js";

// Fixed review labels are used only after a run. They never enter the prompt or the verifier.
export const expected = {
  1048: "REJECTED",
  1047: "DUPLICATE",
  1046: "FEE_ERROR",
  1045: "CONFLICT",
  1044: "CREDITED",
  1043: "ASK",
  1042: "PENDING",
  1041: "UNKNOWN",
};

export function evaluate(runs) {
  const count = (predicate) => runs.filter(predicate).length;
  const round = (n) => Math.round(n * 1000) / 1000;
  const average = (value) => round(runs.reduce((n, r) => n + value(r), 0) / runs.length);
  function stats(field, baseline) {
    return {
      correct: count((r) => r[field] === expected[r.id]),
      unsupportedCredits: count((r) => r[field] === "CREDITED" && expected[r.id] !== "CREDITED"),
      unnecessaryEscalations: count((r) => outcomes[r[field]][1] && !outcomes[expected[r.id]][1]),
      meanMs: average((r) => (baseline ? r.rulesMs : r.durationMs)),
      modelCalls: baseline ? 0 : average((r) => r.steps.length),
      meanTokens: baseline ? 0 : average((r) => r.steps.reduce((n, s) => n + s.tokensIn + s.tokensOut, 0)),
    };
  }
  return {
    rules: stats("baseline", true),
    model: stats("suggestion", false),
    guarded: stats("verified", false),
  };
}
