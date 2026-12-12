const paths = {
  inbox: "M3 13l3-9h12l3 9v7H3z M3 13h5l1.7 3h4.6l1.7-3h5",
  chart: "M4 19V9m8 10V4m8 15v-7",
  code: "M7 6l-6 6 6 6m10-12 6 6-6 6M14 3l-4 18",
  help: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2.3c-1 .7-2 1-2 2.7m0 3h.01",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6",
  check: "m5 12 4 4L19 6",
  arrow: "M5 12h14m-6-6 6 6-6 6",
  up: "M6 18 18 6M6 6h12v12",
  more: "m9 5 7 7-7 7",
  down: "m6 9 6 6 6-6",
  play: "M6 4l13 8-13 8z",
  copy: "M8 8h12v13H8zM15 5V3H3v13h2",
  close: "m6 6 12 12M6 18 18 6",
  clock: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 3",
  processor: "M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2zm-2 5h20M6 15h4",
  agreement: "M6 2h8l5 5v15H5V2h1m8 0v6h5M9 12h6m-6 4h4",
  ledger: "M5 3h15v18H5q-2 0-2-2V5q0-2 2-2zm-2 15q0-2 2-2h15M8 3v13m4-8h4",
  bank: "M2 9h20L12 3 2 9zm3 3v6m5-6v6m4-6v6m5-6v6M2 21h20",
  alert: "M12 3 1.5 21h21L12 3zM12 10v4m0 3v.2",
  block: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0m-13-3 6 6m0-6-6 6",
  info: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v6m0-10h.01",
  lock: "M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3m-4 4v3",
  reset: "M4 11a8 8 0 1 1 2 7M4 5v6h6",
  model: "M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5m-9 5v10M7.5 4.5l9 5",
  sliders: "M3 6h5m4 0h9M8 4h4v4H8zM3 17h11m4 0h3m-7-2h4v4h-4z",
  flag: "M5 22V3m0 1q4-3 8 0t8 0v10q-4 3-8 0t-8 0",
  stop: "M5 5h14v14H5z",
  file: "M7 2h8l5 5v15H4V2h3m8 0v6h5m-12 4h8M8 16h6",
  star: "m12 1 2.3 8.7L23 12l-8.7 2.3L12 23l-2.3-8.7L1 12l8.7-2.3z",
  tree: "M12 2 5 12h3l-5 6h18l-5-6h3zM12 18v4",
  forma: "M4 20V4h16L4 20zm11-5h5v5h-5z",
  orbit: "M18 12a6 6 0 1 1-12 0 6 6 0 1 1 12 0M6 12C-3 24 18 15 22 6c1-3-3-2-7 0",
};
export function icon(name, size = 16) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" stroke="currentColor" fill="${["play", "stop", "star"].includes(name) ? "currentColor" : "none"}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
}
export function esc(s) {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
