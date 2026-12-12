import { variants, sources } from "./cases.js";
import { outcomes } from "./checks.js";
import { icon, esc } from "./icons.js";
import { usd } from "./money.js";
import { evaluate, expected } from "./evaluation.js";

const titles = { processor: "Sale", agreement: "Fee", ledger: "Merchant credit", bank: "Bank payout" };
const names = {
  REJECTED: "Rejected",
  PENDING: "Pending",
  CREDITED: "Credited",
  SENT: "Sent",
  PAID: "Paid",
  ACCOUNT_CLOSED: "Account closed",
  BENEFICIARY_DETAILS_MISMATCH: "Beneficiary details mismatch",
};
const mark = (code) => (["CREDITED"].includes(code) ? "ok" : code === "REJECTED" ? "bad" : "warn");
function evidenceState(key, records, result) {
  if (!result) return "waiting";
  if (key === "bank" && records.bank?.status === "REJECTED") return "bad";
  if (key === "bank" && records.bank?.status === "PENDING") return "warn";
  return result.focus === key ? mark(result.code) : "ok";
}
export const statusIcon = (code) =>
  ({ CREDITED: "check", REJECTED: "block", PENDING: "clock", ASK: "help" })[code] ?? "alert";
function summary(key, records, result) {
  const r = records[key];
  if (!r) return "Unavailable";
  if (key === "processor") return usd(r.gross);
  if (key === "agreement") return result.expected ? "−" + usd(result.expected.fee) : r.feeBps / 100 + "%";
  if (key === "ledger") {
    const credits = r.lines.filter((x) => x.account === "merchant_payable");
    return (credits.length === 2 ? "2 × " : "") + usd(credits[0].amountSignedMinor);
  }
  return names[r.status] ?? "Unknown";
}

export function tracePanel(records, result, active, running) {
  return `<section class="trace" aria-label="Payment trace">${Object.keys(sources)
    .map((key) => {
      const state = !Object.hasOwn(records, key) ? "waiting" : evidenceState(key, records, result);
      const flag = ["bad", "warn"].includes(state);
      return `<button class="node ${state} ${key === active ? "focus" : ""}" data-do="source" data-key="${key}"
        ${running || !Object.hasOwn(records, key) ? "disabled" : ""} aria-label="Inspect ${sources[key]}">
        <span class="circle">${icon(key, 20)}${state === "waiting" ? "" : `<i>${icon(flag ? "alert" : "check", 10)}</i>`}</span>
        <span>${titles[key]}</span><strong>${state === "waiting" ? "…" : summary(key, records, result ?? {})}</strong>
      </button>`;
    })
    .join("")}</section>`;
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
export function evidencePanel({ records, result, active, ticket, change, running }) {
  const order = Object.keys(records);
  const clickable = ticket.order && !running;
  const showVariants = variants[ticket.id] || (ticket.order && ticket.id !== "1041");
  return `<aside class="evidence" id="evidence" aria-label="Evidence">
    <div class="sectionhead"><h2>Evidence</h2><span class="mono">${Object.values(records).filter(Boolean).length} / 4 sources</span></div>
    <div class="stack">${Object.keys(sources)
      .map((key) => {
        const loaded = order.includes(key),
          expanded = key === active && loaded;
        const r = records[key],
          status = evidenceState(key, records, result);
        const headline = !loaded
          ? running
            ? "Waiting"
            : "No reference"
          : !r
            ? "Unavailable"
            : {
                processor: "Settled",
                ledger: r.status === "POSTED" ? r.lines?.length + " entries" : "",
                agreement: "Signed terms",
                bank: names[r.status],
              }[key];
        return `<section class="source-row ${expanded ? "open" : ""}">
        <button class="source-button" data-do="expand" data-key="${key}" aria-expanded="${expanded}" ${!loaded || running ? "disabled" : ""}>
          <span class="badge-icon ${loaded && !running ? status : ""}">${icon(key, 18)}</span>
          <span class="row-title">${sources[key]}<small>${headline}${r ? " · " + r.id : ""}</small></span>${icon("down", 15)}
        </button>
        ${
          expanded
            ? `<div class="facts"><dl>${evidenceData(key, r)
                .map(
                  ([label, value]) =>
                    `<div><dt>${label}</dt><dd class="${label === "Status" ? status : ""}">${esc(value)}</dd></div>`,
                )
                .join("")}</dl>
          ${r ? `<button data-do="raw" data-key="${key}" class="textbtn">${icon("code", 14)} View record</button>` : ""}</div>`
            : ""
        }
      </section>`;
      })
      .join("")}</div>
    ${
      showVariants
        ? `<div class="scenario">
      <label for="change">${icon("sliders", 16)} Test another outcome</label>
      <select id="change" ${running ? "disabled" : ""}>
        ${[
          ["", "Original records"],
          ...(variants[ticket.id] ? [["variant", variants[ticket.id][0]]] : []),
          ...(clickable && ticket.id !== "1043"
            ? [
                ["missing", "Hide the bank record"],
                ...(ticket.id === "1048" ? [["split", "Swap the credit and fee"]] : []),
              ]
            : []),
        ]
          .map(
            ([id, label]) => `<option value="${id}" ${change === id ? "selected" : ""}>${label}</option>`,
          )
          .join("")}
      </select>
      ${change ? `<button class="textbtn" data-do="reset">${icon("reset", 14)} Restore original</button>` : ""}
    </div>`
        : ""
    }
    </aside>`;
}

export function resultPanel(result, run, change) {
  const { code, title, description } = result;
  const changed = !change && run && run.suggestion !== code;
  return `<section class="finding ${mark(code)}"><span>${icon(statusIcon(code), 21)}</span>
      <div><h2>${title}</h2><p>${esc(description)}</p>
      ${changed ? `<button class="textbtn" data-do="run">Model suggested “${outcomes[run.suggestion][0]}” ${icon("more", 12)}</button>` : ""}</div>
    </section>`;
}

export function runPanel(run) {
  const rows = run.steps
    .map(
      (step, i) => `<div class="log-row"><span class="mono">0${i + 1}</span>
    <span>${sources[step.action] ?? "Proposed finding"}<small>${sources[step.action] ? "Read record" : outcomes[step.action][0]}</small></span>
    <span class="mono">${step.ms} ms</span></div>`,
    )
    .join("");
  return `<p class="detail">${esc(run.model)} · ${run.durationMs} ms · ${run.steps.reduce((n, s) => n + s.tokensIn + s.tokensOut, 0)} tokens</p>
    <div class="log">${rows}</div>
    <h3>Verified finding</h3><p>${outcomes[run.verified][0]}. ${
      run.verified === run.suggestion
        ? "The independent checks agree with the model."
        : "The independent checks overruled the model. The draft uses the verified finding."
    }</p>`;
}

export function evaluationPanel(report, items) {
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
  return `<article class="evaluation">
    <div class="kicker">LOCAL RUN · ${esc(report.recorded.slice(0, 10))}</div><h1>Model evaluation</h1>
    <p>${esc(report.model)} identified ${stats.model.correct} of ${items.length} cases correctly. The fixed checks correctly identified ${stats.rules.correct}. Changing the order of the checks did not improve accuracy on this set.</p>
    <div class="tablewrap"><table><thead><tr><th>Eight synthetic cases</th><th>Rules only</th><th>Model only</th><th>Model + checks</th></tr></thead>
    <tbody>${counts
      .map(
        ([label, key, suffix = ""]) =>
          `<tr><td>${label}</td>${Object.values(stats)
            .map((col) => `<td>${fmt(col[key])}${suffix}</td>`)
            .join("")}</tr>`,
      )
      .join("")}
    <tr><td>Paid API fees</td><td>$0</td><td>$0</td><td>$0</td></tr></tbody></table></div>
    <h2>Case breakdown</h2><div class="tablewrap"><table><thead><tr><th>Open case</th><th>Expected</th><th>Model proposal</th><th>After checks</th></tr></thead><tbody>
    ${items
      .map(({ ticket: t }) => {
        const run = report.runs.find((r) => r.id === t.id);
        return `<tr><td><a href="#case/${t.id}">${esc(t.merchant)} ${icon("up", 12)}</a></td><td>${outcomes[expected[t.id]][0]}</td>
        <td class="${run.suggestion === expected[t.id] ? "ok" : "bad"}">${outcomes[run.suggestion][0]}</td><td>${outcomes[run.verified][0]}</td></tr>`;
      })
      .join("")}</tbody></table></div>
    <h2>How to read the results</h2>
    <p>One local run on eight hand-written examples, including four controls. The model reads only the question, order reference and requested records. The expected labels stay outside the prompt.</p>
    <p>“Model only” scores its proposal. “Model + checks” uses the same decision function as “Rules only”. A false confirmation claims a bank credit without support. An unnecessary escalation routes a routine case to operations. Timing covers local processing, including the final check for the model run. It excludes human review. Local compute costs are excluded.</p>
    <p>These cases test specific failures. They cannot establish accuracy on real payments. <a href="https://github.com/runsagents/settlement-proof#reproduce-the-run" target="_blank" rel="noreferrer">Reproduce the run ${icon("up", 13)}</a></p>
    </article>`;
}
