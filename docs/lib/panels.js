import { variants, sources } from "./cases.js";
import { outcomes } from "./checks.js";
import { icon, esc } from "./icons.js?v=4cff4c6";
import { usd } from "./money.js";
import { evaluate, expected } from "./evaluation.js";

const names = {
  REJECTED: "Rejected",
  PENDING: "Pending",
  CREDITED: "Credited",
  SENT: "Sent",
  PAID: "Paid",
  ACCOUNT_CLOSED: "Account closed",
  BENEFICIARY_DETAILS_MISMATCH: "Beneficiary details mismatch",
};

export const tone = (code) => (code === "CREDITED" ? "ok" : code === "REJECTED" ? "bad" : "warn");

function summary(key, records, result) {
  const r = records[key];
  if (!r) return ["Bank payout", "Unavailable"];
  switch (key) {
    case "processor":
      return ["Sale settled", usd(r.gross)];
    case "agreement":
      return [
        "Commission · " + r.feeBps / 100 + "%",
        result.expected ? "−" + usd(result.expected.fee) : "Unknown",
      ];
    case "ledger": {
      const credits = r.lines.filter((line) => line.account === "merchant_payable");
      return [
        "Merchant credit",
        (credits.length > 1 ? credits.length + " × " : "") + usd(credits[0].amountSignedMinor),
      ];
    }
    case "bank":
      return ["Bank payout", names[r.status] ?? "Unknown"];
  }
}

function evidenceData(key, r) {
  if (!r) return [["Record", "Unavailable"]];
  switch (key) {
    case "processor":
      return [
        ["Order", "#" + r.order],
        ["Payment", r.id],
        ["Sale", usd(r.gross)],
        ["Processor", "Settled"],
        ["Transfer", r.transferId],
        ["Payout status", names[r.transfer]],
      ];
    case "agreement":
      return [
        ["Agreement", r.id],
        ["Merchant", r.merchantId],
        ["Commission", r.feeBps / 100 + "%"],
        ["Beneficiary", r.beneficiary],
        ["Currency", r.currency],
      ];
    case "ledger":
      return [
        ["Journal", r.id],
        ["Payment", r.payment],
        ...r.lines.map((x) => [
          { processor_clearing: "Clearing", merchant_payable: "Merchant", fee_revenue: "Commission" }[
            x.account
          ],
          (x.amountSignedMinor >= 0 ? "+" : "−") + usd(Math.abs(x.amountSignedMinor)),
        ]),
      ];
    case "bank":
      return [
        ["Transfer", r.transferId],
        ["Beneficiary", r.beneficiary],
        ["Amount", usd(r.amount)],
        ["Status", names[r.status]],
        ...(r.reason ? [["Reason", names[r.reason]]] : []),
      ];
  }
}

export function evidencePanel({ records, result, active, ticket }) {
  if (!ticket.order)
    return '<p class="empty">The model needs an order number to check the payment records.</p>';
  return `<section class="records" aria-label="Payment evidence">${Object.keys(sources)
    .map((key) => {
      const record = records[key];
      const [label, value] = summary(key, records, result);
      const open = active === key;
      const source = key === "bank" ? (record?.transferId ?? "No record") : sources[key];
      const colour = key === result.focus ? tone(result.code) : "";
      return `<div class="record">
       <button class="record-line" data-do="expand" data-key="${key}" aria-expanded="${open}" aria-controls="record-${key}">
         <span>${label}</span><span class="origin">${esc(source)}</span>
         <span class="amount ${colour}">${esc(value)}</span>${icon("down", 14)}
       </button>
       <div class="record-info" id="record-${key}" ${open ? "" : "hidden"}>
         ${
           open
             ? `<dl>${evidenceData(key, record)
                 .map(([name, val]) => `<div><dt>${name}</dt><dd>${esc(val)}</dd></div>`)
                 .join("")}</dl>
           ${record ? `<button class="link" data-do="raw" data-key="${key}">View record ${icon("code", 14)}</button>` : ""}`
             : ""
         }
       </div>
    </div>`;
    })
    .join("")}</section>`;
}

export function scenarioOptions(original) {
  const ticket = original.ticket;
  return [
    ...(variants[ticket.id] ? [["variant", variants[ticket.id][0]]] : []),
    ...(ticket.order && original.records.bank ? [["missing", "Hide the bank record"]] : []),
    ...(ticket.id === "1048" ? [["split", "Swap the credit and fee"]] : []),
  ];
}

export function scenarioPanel(original, change) {
  const options = scenarioOptions(original);
  if (!options.length) return "";
  return `<div class="experiment">
     <label class="select-action">
       <span>${change ? options.find(([key]) => key === change)[1] : "Test another outcome"}</span> ${icon("down", 14)}
       <select id="change" aria-label="Test another outcome">
         ${[["", "Original records"], ...options]
           .map(
             ([key, label]) =>
               `<option value="${key}" ${key === change ? "selected" : ""}>${label}</option>`,
           )
           .join("")}
       </select>
     </label>
     ${change ? '<button class="link" data-do="reset">Restore original</button>' : ""}
  </div>`;
}

export function runPanel(run, records, result, isRecorded) {
  const rows = run.steps
    .map(({ action, ms }, i) => {
      const source = sources[action];
      const value = source
        ? summary(action, records, result)
            .filter((part) => part !== source)
            .join(" · ")
        : run.suggestion === run.verified
          ? "Confirmed"
          : "Overruled";
      return `<div class="log-row"><span class="mono">${String(i + 1).padStart(2, "0")}</span>
      <span>${source ?? "Model proposal"}<small>${esc(value)}</small></span>
      <span class="mono">${ms} ms</span></div>`;
    })
    .join("");
  const tokens = run.steps.reduce((n, s) => n + s.tokensIn + s.tokensOut, 0);
  const proposal = outcomes[run.suggestion][0];
  const comparison =
    run.verified === run.suggestion
      ? `The model and the payment checks agree on “${proposal}”.`
      : `The model suggested <strong>“${proposal}”</strong>. The payment checks overruled it.`;
  return `<p class="comparison">${comparison}</p>
    <div class="log">${rows}</div>
    <p class="detail">${isRecorded ? "Recorded" : "Live"} · ${esc(run.model)} · ${run.durationMs} ms · ${tokens} tokens</p>`;
}

export function evaluationPanel(report, items, section) {
  const stats = evaluate(report.runs);
  const fmt = (n) => (Math.round(n * 100) / 100).toLocaleString("en-US");
  const counts = [
    ["Correct findings", "correct"],
    ["Unsupported credit confirmations", "unsupportedCredits"],
    ["Unnecessary escalations", "unnecessaryEscalations"],
    ["Mean run time", "meanMs", " ms"],
    ["Mean model calls", "modelCalls"],
    ["Mean tokens", "meanTokens"],
  ];
  const columns = ["Rules only", "Model only", "Model + checks"];
  const row = (name, values) =>
    `<tr><th scope="row">${name}</th>${values.map((v, i) => `<td data-label="${columns[i]}">${v}</td>`).join("")}</tr>`;
  const metrics = `<table class="metrics"><thead><tr><th>Measure</th>${columns.map((v) => `<th>${v}</th>`).join("")}</tr></thead>
    <tbody>${counts
      .map(([label, key, suffix = ""]) =>
        row(
          label,
          Object.values(stats).map((col) => fmt(col[key]) + suffix),
        ),
      )
      .join("")}
    ${row("Paid API fees", ["$0", "$0", "$0"])}</tbody></table>`;
  const breakdown = `<table class="breakdown"><thead><tr><th>Merchant</th><th>Model proposal</th><th>After checks</th></tr></thead><tbody>
    ${items
      .map(({ ticket: t }) => {
        const run = report.runs.find((r) => r.id === t.id);
        return `<tr><th scope="row"><a href="#case/${t.id}">${esc(t.merchant)} ${icon("more", 12)}</a></th>
        <td data-label="Model" class="${run.suggestion === expected[t.id] ? "" : "bad"}">${outcomes[run.suggestion][0]}</td>
        <td data-label="Checked">${outcomes[run.verified][0]}${run.verified === expected[t.id] ? "" : ` (expected ${outcomes[expected[t.id]][0]})`}</td></tr>`;
      })
      .join("")}</tbody></table>`;
  const method = `<div class="prose">
    <p>We tested ${esc(report.model)} on ${esc(report.recorded.slice(0, 10))} with four merchant enquiries and four controls. The model saw the question, order reference and requested records. We kept the expected answers out of its input.</p>
    <p>The model chose the order of the reads and suggested a finding. The final decision used the same checks as the rules-only run. A false confirmation claims a bank credit without evidence. An unnecessary escalation sends a routine case to operations.</p>
    <p>Time covers local processing. The model and checked results share one timed run. Figures exclude human review time and local computing costs. Eight synthetic examples cannot predict performance on real payments.</p>
    <a href="https://github.com/runsagents/settlement-proof#reproduce-the-run" target="_blank" rel="noreferrer">Reproduce the run ${icon("up", 14)}</a>
  </div>`;
  return `<article class="evaluation">
    <h1>Model evaluation</h1>
    <p class="intro">On eight synthetic cases, the model got <strong>${stats.model.correct} of 8</strong> right. The rules got <strong>${stats.rules.correct} of 8</strong> right. The rules determine the draft reply.</p>
    <div class="tabs">${[
      ["cases", "Case results"],
      ["metrics", "Metrics"],
      ["method", "Method"],
    ]
      .map(
        ([key, label]) =>
          `<button data-do="evaluation" data-key="${key}" aria-pressed="${section === key}">${label}</button>`,
      )
      .join("")}</div>
    ${{ cases: breakdown, metrics, method }[section]}
  </article>`;
}
