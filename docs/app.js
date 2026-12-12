import live from "./runtime.js";
import { cases, allCases, sources, readSource, withChange } from "./lib/cases.js";
import { rules, decision } from "./lib/checks.js";
import { tracePanel, evidencePanel, resultPanel, runPanel, evaluationPanel } from "./lib/panels.js";
import { icon, esc } from "./lib/icons.js";

const $ = (selector) => document.querySelector(selector);
const main = $("#workspace"),
  modal = $("#modal");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
for (const el of document.querySelectorAll("[data-icon]")) el.innerHTML = icon(el.dataset.icon, 17);
const state = {
  id: cases[0].ticket.id,
  page: "case",
  tab: "reply",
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
const isBusy = () => !!state.pending;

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
  Object.assign(state, data, { active: data.result.focus, run: state.change ? null : recorded() });
}
function queueRows() {
  const items = cases.filter(({ ticket: t }) =>
    [t.title, t.merchant, t.order, t.id].join(" ").toLowerCase().includes(state.query.toLowerCase().trim()),
  );
  return (
    items
      .map((c) => {
        const t = c.ticket,
          reviewed = state.reviewed.has(t.id);
        return `<a href="#case/${t.id}" class="case ${state.id === t.id ? "selected" : ""}" ${state.id === t.id ? 'aria-current="true"' : ""}>
        <div class="case-line"><span class="priority ${reviewed ? "done" : t.priority}">${
          reviewed ? icon("check", 13) : "<i></i><i></i><i></i>"
        }${reviewed ? "Reviewed" : t.priority}</span><time>${t.time}</time></div>
        <strong>${esc(t.title)}</strong>
        <div class="case-meta"><span class="emblem e${t.id}">${icon(["star", "tree", "forma", "orbit"][cases.indexOf(c)], 14)}</span>${esc(t.merchant)}</div>
        <div class="case-ref">#${t.id} <b>·</b> ${new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(c.records.processor.gross / 100)}</div>
      </a>`;
      })
      .join("") ||
    '<p class="empty">No matching cases.</p><button class="textbtn" data-do="clear">Clear search</button>'
  );
}

function queue() {
  return `<aside class="queue" aria-label="Case queue">
      <div class="sectionhead"><h2>Case queue <span class="count">${cases.length}</span></h2></div>
      <label class="search">${icon("search", 16)}<input id="search" type="search" autocomplete="off" placeholder="Search cases" aria-label="Search cases" value="${esc(state.query)}"></label>
      <div id="rows">${queueRows()}</div>
      <div class="queue-bottom">${icon("lock", 14)} Read-only workspace</div>
    </aside>
    <div class="switcher">
      <select id="jump" aria-label="Select a case">
        ${(isControl() ? [item(), ...cases] : cases).map(({ ticket: t }) => `<option ${t.id === state.id ? "selected" : ""} value="${t.id}">#${t.id} · ${esc(t.title)}</option>`).join("")}
      </select>
    </div>`;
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
function replyPanel() {
  const reviewed = state.reviewed.has(state.id);
  return `<section class="response">
    <div class="response-tabs"><div>${[
      ["reply", "Merchant reply"],
      ["note", "Internal note"],
    ]
      .map(
        ([id, label]) =>
          `<button data-do="tab" data-key="${id}" aria-pressed="${state.tab === id}">${label}</button>`,
      )
      .join("")}</div>
      <button class="textbtn" data-do="copy" title="Copy draft" aria-label="Copy draft">${icon("copy", 15)} <span>Copy</span></button>
    </div>
    <p class="draft">${fmt(textToCopy())}</p>
    <div class="actions"><span>${icon("lock", 13)} Draft only</span>
    ${
      state.change
        ? `<button class="secondary" data-do="reset">${icon("reset", 14)} Restore original</button>`
        : `<button class="${reviewed ? "secondary" : "primary"}" data-do="review">${icon(reviewed ? "reset" : "check", 16)} ${reviewed ? "Undo review" : "Mark reviewed"}</button>`
    }
    </div>
  </section>`;
}
function tracking() {
  const keys = Object.keys(state.records);
  if (!state.run)
    return '<div class="finding warn"><span class="spinner"></span> Waiting for the local server…</div>';
  return `<section class="tracking"><h2>Replaying the investigation</h2>
      <ol>${keys.map((k) => `<li>${icon("check")} ${sources[k]}<span>${state.records[k]?.id ?? "Unavailable"}</span></li>`).join("")}</ol>
      <div><span class="spinner"></span>${keys.length === state.run.steps.length - 1 ? "Checking the proposed finding" : "Reading source records"}</div></section>`;
}
function casePanel() {
  const c = current(),
    t = c.ticket,
    busy = isBusy();
  const runButton = busy
    ? `<button class="secondary" data-do="stop">${icon("stop", 12)} Skip</button>`
    : state.change
      ? '<span class="whatif">What-if · Rules only</span>'
      : `<button class="replay" data-do="replay">${icon("play", 13)} Replay<span> run</span></button>`;
  const owner = state.result?.owner;
  return `<article class="investigation">
    <div class="heading">
      <div><div class="kicker">${isControl() ? "CONTROL" : "CASE"} #${t.id} ${t.order ? " · ORDER #" + t.order : ""}</div>
      <h1>${esc(t.title)}</h1></div>
      <div class="buttons">${live && !state.change && !busy ? `<button class="secondary" data-do="live">Run ${live === "local" ? "local" : "OpenAI"}</button>` : ""}${runButton}</div>
    </div>
    ${isControl() ? '<a class="back" href="#evaluation">Back to evaluation</a>' : ""}
    <section class="question">
      <div class="sender"><span class="emblem e${t.id}">${icon(["star", "tree", "forma", "orbit"][cases.indexOf(item())] ?? "file", 17)}</span>${esc(t.merchant)}
      <time>${t.time}</time></div>
      <p>${esc(t.message)}</p>
    </section>
    <div class="tracetitle"><h2>Payment trace</h2>
    ${state.run && !busy ? `<button class="textbtn" data-do="run">${icon("model", 15)} ${state.run === recorded() ? "Recorded run" : "Live result"} ${icon("more", 12)}</button>` : ""}</div>
    ${tracePanel(state.records, state.result, state.active, busy)}
    ${
      busy
        ? tracking()
        : `${resultPanel(state.result, state.run, state.change)}
      <div class="owner">${icon(owner ? "flag" : "info", 14)} ${owner ? `Review by <strong>${owner}</strong>` : "No escalation required"}</div>
      ${replyPanel()}`
    }
    <button class="mobile-evidence textbtn" data-do="evidence">Inspect evidence ${icon("down")}</button>
  </article>`;
}
function draw() {
  const evalPage = state.page === "evaluation";
  $("#cases").href = "#case/" + (isControl() ? cases[0].ticket.id : state.id);
  for (const id of ["cases", "evaluation"]) {
    const a = $("#" + id);
    if ((id === "evaluation") === evalPage) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  main.className = evalPage ? "results" : "workspace";
  main.innerHTML = evalPage
    ? evaluationPanel(report, allCases)
    : queue() + casePanel() + evidencePanel({ ...state, ticket: current().ticket, running: isBusy() });
  document.title = (evalPage ? "Evaluation" : item().ticket.title) + " · Settlement Investigator";
}
function route() {
  if (modal.open) modal.close();
  state.pending?.abort();
  state.pending = null;
  $("#notice").textContent = "";
  const [, id] = location.hash.split("/");
  state.page = location.hash === "#evaluation" ? "evaluation" : "case";
  if (state.page === "case") {
    state.id = allCases.some((c) => c.ticket.id === id) ? id : cases[0].ticket.id;
    state.change = "";
    state.tab = "reply";
    showCase();
  }
  draw();
  window.scrollTo(0, 0);
}
function restore() {
  state.change = "";
  state.tab = "reply";
  showCase();
  draw();
}
async function replay(useLive) {
  const abort = new AbortController();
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
    state.active = state.result.focus;
    state.pending = null;
    draw();
    notice(state.result.title);
  } catch (err) {
    if (abort.signal.aborted) return;
    state.pending = null;
    showCase();
    draw();
    notice(err.message + " Showing the original records.");
  }
}
function focusSource(key, toggle) {
  state.active = toggle && state.active === key ? null : key;
  draw();
  const button = $('[data-do="expand"][data-key="' + key + '"]');
  button?.focus({ preventScroll: true });
  if (innerWidth <= 1080 && !toggle)
    button?.scrollIntoView({ block: "start", behavior: reduced.matches ? "instant" : "smooth" });
}

document.addEventListener("input", (e) => {
  if (e.target.id === "search") {
    state.query = e.target.value;
    $("#rows").innerHTML = queueRows();
  }
});
document.addEventListener("change", (e) => {
  if (e.target.id === "jump") location.hash = "case/" + e.target.value;
  if (e.target.id === "change") {
    state.change = e.target.value;
    state.tab = "reply";
    showCase();
    draw();
    if (innerWidth <= 1080) $(".finding").scrollIntoView({ block: "center" });
    notice(state.result.title);
  }
});
document.addEventListener("click", async (e) => {
  const button = e.target.closest("[data-do]");
  if (!button) return;
  const key = button.dataset.key;
  switch (button.dataset.do) {
    case "clear":
      state.query = "";
      $("#search").value = "";
      $("#rows").innerHTML = queueRows();
      $("#search").focus();
      break;
    case "close":
      modal.close();
      break;
    case "help":
      dialog(
        "How it works",
        `<p>Choose a synthetic merchant enquiry and replay the recorded model calls. The animation is slowed down so you can follow each read.</p>
      <p>The model picks the source order and suggests a finding. Independent code checks the records, selects a permitted reply and identifies the team that should review it.</p>
      <p>Open an evidence row to inspect the original record. Change one input to rerun the rules locally. Nothing is sent, paid or retried. Review marks last until you reload.</p>
      <a href="#evaluation" data-do="close">See the evaluation ${icon("arrow", 14)}</a>`,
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
      break;
    case "source":
      focusSource(key, false);
      break;
    case "expand":
      focusSource(key, true);
      break;
    case "raw":
      dialog(sources[key], `<pre>${esc(JSON.stringify(state.records[key], null, 2))}</pre>`);
      break;
    case "run":
      dialog(state.run === recorded() ? "Recorded model run" : "Live model run", runPanel(state.run));
      break;
    case "tab":
      state.tab = key;
      draw();
      $('[data-do="tab"][data-key="' + key + '"]').focus({ preventScroll: true });
      break;
    case "review": {
      const approved = state.reviewed.has(state.id);
      if (approved) state.reviewed.delete(state.id);
      else state.reviewed.add(state.id);
      draw();
      notice(approved ? "Review undone" : "Marked reviewed. Nothing was sent.");
      break;
    }
    case "copy": {
      const text = textToCopy();
      try {
        await navigator.clipboard.writeText(text);
        notice("Draft copied");
      } catch {
        dialog("Copy draft", `<textarea readonly>${esc(text)}</textarea>`);
        modal.querySelector("textarea").select();
      }
      break;
    }
    case "evidence":
      $("#evidence").scrollIntoView({ block: "start" });
      break;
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
