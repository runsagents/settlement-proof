import live from "./runtime.js";
import { cases, allCases, controls, sources, readSource, withChange } from "./lib/cases.js";
import { rules, decision } from "./lib/checks.js";
import { evidencePanel, scenarioPanel, runPanel, evaluationPanel, tone } from "./lib/panels.js?v=4cff4c6";
import { icon, esc } from "./lib/icons.js?v=4cff4c6";
import { usd } from "./lib/money.js";

const $ = (selector) => document.querySelector(selector);
const main = $("#workspace"),
  modal = $("#modal");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
for (const el of document.querySelectorAll("[data-icon]")) el.innerHTML = icon(el.dataset.icon, 14);
const state = {
  id: cases[0].ticket.id,
  page: "case",
  tab: "evidence",
  evaluation: "cases",
  query: "",
  change: "",
  active: null,
  reviewed: new Set(),
  pending: null,
  records: {},
  result: null,
  run: null,
};
let report, noticeTimer;
const item = () => allCases.find((c) => c.ticket.id === state.id);
const current = () => withChange(item(), state.change);
const recorded = () => report.runs.find((r) => r.id === state.id);
const isControl = () => !cases.includes(item());
const fmt = (str) => esc(str).replaceAll("\n", "<br>");

function notice(text) {
  clearTimeout(noticeTimer);
  $("#notice").textContent = text;
  noticeTimer = setTimeout(() => {
    $("#notice").textContent = "";
  }, 2800);
}

function dialog(title, html) {
  modal.innerHTML = `<div class="sectionhead"><h2 id="modal-title">${esc(title)}</h2><button aria-label="Close" data-do="close">${icon("close", 19)}</button></div>${html}`;
  modal.showModal();
}

function showCase() {
  const data = rules(current());
  Object.assign(state, data, { active: null, run: state.change ? null : recorded() });
}
function note() {
  const t = current().ticket,
    r = state.result;
  return [
    r.owner ? "For " + r.owner : "Support review",
    t.merchant + " · Case #" + t.id,
    r.title + ". " + r.description,
    r.next,
    ...Object.entries(state.records).map(
      ([key, row]) => sources[key] + " · " + (row?.id ?? "record missing"),
    ),
  ].join("\n");
}
const textToCopy = () => (state.tab === "reply" ? state.result.reply : note());

function queueRows() {
  const matching = cases.filter(({ ticket: t }) =>
    [t.title, t.merchant, t.order, t.id].join(" ").toLowerCase().includes(state.query.toLowerCase().trim()),
  );
  return (
    matching
      .map(
        ({ ticket: t, records }) => `<a class="case" href="#case/${t.id}" data-do="select-case"
       ${t.id === state.id ? 'aria-current="true"' : ""}>
       <span><strong>${esc(t.title)}</strong><small>${esc(t.merchant)} · #${t.id}</small></span>
       <span>${usd(records.processor.gross)}<small>${state.reviewed.has(t.id) ? "Reviewed" : t.priority + " priority"} · ${t.time}</small></span></a>`,
      )
      .join("") || '<p>No matching cases.</p><button class="link" data-do="clear">Clear search</button>'
  );
}
function showQueue() {
  state.query = "";
  dialog(
    "Cases",
    `<input id="search" type="search" placeholder="Search by merchant, order or case" aria-label="Search cases" autocomplete="off">
   <div id="rows">${queueRows()}</div>`,
  );
  $("#search").focus();
}

function navigation(t) {
  const list = isControl() ? controls : cases;
  const i = list.indexOf(item());
  function step(offset, label) {
    const target = list[i + offset];
    return target
      ? `<a href="#case/${target.ticket.id}" aria-label="${label} case" title="${esc(target.ticket.title)}">${icon("more", 15)}</a>`
      : `<button disabled aria-label="${label} case">${icon("more", 15)}</button>`;
  }
  return `<div class="casebar">
     ${
       isControl()
         ? `<span>Case #${t.id}</span>`
         : `<button data-do="queue" class="picker" aria-label="Choose case, current case ${t.id}" aria-haspopup="dialog">Case #${t.id} ${icon("down", 14)}</button>`
     }
     <div class="stepper">${step(-1, "Previous")}<span>${isControl() ? "Control " : ""}${i + 1} of ${list.length}</span>${step(1, "Next")}</div>
  </div>`;
}

function responsePanel() {
  const reviewed = state.reviewed.has(state.id),
    reply = state.tab === "reply";
  return `<section class="response">
    <p>${fmt(textToCopy())}</p>
    <div class="response-actions">
      <button data-do="copy" class="link">${icon("copy", 14)} Copy ${reply ? "draft" : "note"}</button>
      ${!state.change ? `<button class="secondary" data-do="review">${reviewed ? "Undo review" : "Mark reviewed"}</button>` : ""}
    </div>
  </section>`;
}
function caseTabs(t) {
  const tabs = [
    ["evidence", "Evidence"],
    ["reply", "Draft reply"],
    ["note", "Internal note"],
  ];
  if (state.run) tabs.push(["run", state.run === recorded() ? "Model run" : "Live run"]);
  const selected = state.tab;
  return `<div class="tabs" aria-label="Case details">${tabs
    .map(
      ([key, title]) =>
        `<button data-do="tab" data-key="${key}" aria-pressed="${key === selected}">${title}</button>`,
    )
    .join("")}</div>
    ${
      selected === "evidence"
        ? evidencePanel({ ...state, ticket: t }) + scenarioPanel(item(), state.change)
        : selected === "run"
          ? runPanel(state.run, state.records, state.result, state.run === recorded())
          : responsePanel()
    }`;
}

function progress() {
  const keys = Object.keys(state.records);
  if (!state.run) return '<p class="working" role="status">Waiting for the model…</p>';
  const done = keys.length === state.run.steps.length - 1;
  return `<section class="progress" aria-live="polite">
    <h2>${done ? "Checking the model’s answer…" : "Replaying the investigation…"}</h2>
    <ol>${keys.map((k) => `<li><span>${sources[k]}</span><span class="mono">${state.records[k]?.id ?? "Unavailable"}</span></li>`).join("")}</ol>
    </section>`;
}

function finding() {
  const r = state.result;
  return `<section class="finding finding-${tone(r.code)}">
    <h2 id="finding" tabindex="-1">${r.title}</h2>
    <p>${esc(r.description)}</p>
  </section>`;
}

function casePanel() {
  const t = current().ticket;
  const reviewed = state.reviewed.has(t.id) && !state.change;
  const actions = state.pending
    ? `<button class="secondary" data-do="stop">${state.run ? "Skip" : "Cancel"}</button>`
    : state.change
      ? '<span class="simulated">Rules only</span>'
      : `${live ? `<button class="secondary" data-do="live">Run ${live === "local" ? "local" : "OpenAI"}</button>` : ""}
      <button data-do="replay" class="primary" aria-label="Replay investigation">${icon("play", 12)} Replay</button>`;
  return `<article>
    ${navigation(t)}
    <div class="title"><h1>${esc(t.title)}</h1><div class="controls">${actions}</div></div>
    <section class="question">
      <div class="sender"><strong>${esc(t.merchant)}</strong><time>${t.time}</time>${reviewed ? '<span class="ok">Reviewed</span>' : ""}</div>
      <p>${esc(t.message)}</p>
    </section>
    ${state.pending ? progress() : finding() + caseTabs(t)}
  </article>`;
}

function draw() {
  const evalPage = state.page === "evaluation";
  const nav = $("#evaluation");
  nav.href = evalPage ? "#case/" + (isControl() ? cases[0].ticket.id : state.id) : "#evaluation";
  nav.textContent = evalPage ? "Cases" : "Evaluation";
  main.className = evalPage ? "results" : "workspace";
  main.innerHTML = evalPage ? evaluationPanel(report, allCases, state.evaluation) : casePanel();
  document.title = (evalPage ? "Evaluation" : item().ticket.title) + " · Settlement Investigator";
}
function route() {
  modal.close();
  state.pending?.abort();
  state.pending = null;
  $("#notice").textContent = "";
  const [, id] = location.hash.split("/");
  state.page = location.hash === "#evaluation" ? "evaluation" : "case";
  if (state.page === "case") {
    state.id = allCases.some((c) => c.ticket.id === id) ? id : cases[0].ticket.id;
    state.change = "";
    state.tab = "evidence";
    showCase();
  }
  draw();
  window.scrollTo(0, 0);
}
function restore() {
  state.change = "";
  state.tab = "evidence";
  showCase();
  draw();
}
async function replay(useLive) {
  const abort = new AbortController();
  state.tab = "evidence";
  state.pending = abort;
  state.run = useLive ? null : recorded();
  state.records = {};
  state.active = null;
  state.result = null;
  draw();
  const pause = () => new Promise((resolve) => setTimeout(resolve, reduced.matches ? 0 : 690));
  try {
    if (useLive) {
      const res = await fetch("./investigate/" + state.id, {
        method: "POST",
        headers: { "X-Investigate": "run" },
        signal: abort.signal,
      });
      if (!res.ok) throw Error("Could not run the model. Check the server settings.");
      const liveRun = await res.json();
      if (abort.signal.aborted) return;
      state.run = liveRun;
    }
    const run = state.run;
    if (run.id !== state.id || run.inputHash !== recorded().inputHash)
      throw Error("Records changed. Refresh this page.");
    for (const { action } of run.steps.slice(0, -1)) {
      if (!useLive) await pause();
      if (abort.signal.aborted) return;
      state.records[action] = readSource(item(), action);
      state.active = action;
      draw();
    }
    if (!useLive) await pause();
    if (abort.signal.aborted) return;
    state.result = decision(item().ticket, state.records);
    if (state.result.code !== run.verified) throw Error("The recording is out of date.");
    state.active = null;
    state.pending = null;
    state.tab = "run";
    draw();
    $("#finding")?.focus({ preventScroll: true });
  } catch (err) {
    if (abort.signal.aborted) return;
    state.pending = null;
    showCase();
    draw();
    notice(err.message + " Showing the original records.");
  }
}

function redrawAndFocus(selector) {
  draw();
  $(selector)?.focus({ preventScroll: true });
}
document.addEventListener("input", (e) => {
  if (e.target.id === "search") {
    state.query = e.target.value;
    $("#rows").innerHTML = queueRows();
  }
});
document.addEventListener("change", (e) => {
  if (e.target.id !== "change") return;
  state.change = e.target.value;
  state.tab = "evidence";
  showCase();
  draw();
  if ($("#finding").getBoundingClientRect().top < 0) $("#finding").scrollIntoView({ block: "center" });
  $("#finding").focus({ preventScroll: true });
});

document.addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-do]");
  if (!btn) return;
  const key = btn.dataset.key;
  switch (btn.dataset.do) {
    case "skip":
      e.preventDefault();
      main.focus();
      main.scrollIntoView();
      break;
    case "queue":
      showQueue();
      break;
    case "clear":
      state.query = "";
      $("#search").value = "";
      $("#rows").innerHTML = queueRows();
      $("#search").focus();
      break;
    case "select-case":
      modal.close();
      if (btn.hash === location.hash) route();
      break;
    case "close":
      modal.close();
      break;
    case "help":
      dialog(
        "How it works",
        `<p>These are fictional merchants and payment records. Select a case to see why a payout needs attention.</p>
      <p>Replay shows the order in which the model read the records, slowed down for clarity. The model proposes a finding. Independent checks determine the draft reply.</p>
      <p>Expand any evidence row to inspect its source. Test another outcome to change one record and rerun the checks locally.</p>
      <p>Nothing is sent or paid. Review marks last until you reload.</p>
      <a href="#evaluation" data-do="close">Model evaluation ${icon("arrow", 14)}</a>`,
      );
      break;
    case "replay":
      await replay(false);
      break;
    case "live":
      if (live) await replay(true);
      break;
    case "stop":
      state.pending?.abort();
      state.pending = null;
      restore();
      break;
    case "reset":
      restore();
      $("#change")?.focus({ preventScroll: true });
      break;
    case "expand":
      state.active = state.active === key ? null : key;
      redrawAndFocus('[data-do="expand"][data-key="' + key + '"]');
      break;
    case "raw":
      dialog(sources[key], `<pre>${esc(JSON.stringify(state.records[key], null, 2))}</pre>`);
      break;
    case "tab":
    case "evaluation":
      state[btn.dataset.do] = key;
      redrawAndFocus('[data-do="' + btn.dataset.do + '"][data-key="' + key + '"]');
      break;
    case "review": {
      const done = state.reviewed.has(state.id);
      if (done) state.reviewed.delete(state.id);
      else state.reviewed.add(state.id);
      redrawAndFocus('[data-do="review"]');
      notice(done ? "Review undone" : "Marked reviewed. Nothing was sent.");
      break;
    }
    case "copy": {
      const text = textToCopy();
      try {
        await navigator.clipboard.writeText(text);
        notice("Copied");
      } catch {
        dialog("Copy text", `<textarea readonly>${esc(text)}</textarea>`);
        modal.querySelector("textarea").select();
      }
      break;
    }
  }
});
modal.addEventListener("click", (e) => {
  if (e.target === modal) {
    const box = modal.getBoundingClientRect();
    if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom)
      modal.close();
  }
});
try {
  const response = await fetch("./replay.json", { cache: "no-cache" });
  if (!response.ok) throw Error("No replay available.");
  report = await response.json();
  for (const c of allCases) {
    const run = report.runs.find((r) => r.id === c.ticket.id);
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(c)));
    const id = [...new Uint8Array(hash)].map((x) => x.toString(16).padStart(2, "0")).join("");
    if (run?.verified !== rules(c).result.code || run.inputHash !== id)
      throw Error("Missing or stale run.");
  }
  window.addEventListener("hashchange", route);
  route();
} catch (err) {
  main.innerHTML =
    '<p class="loading">Unable to load the case records. <a href="./">Reload workspace</a></p>';
  console.error(err);
}
