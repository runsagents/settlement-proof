const paths = {
  code: "M7 6l-6 6 6 6m10-12 6 6-6 6M14 3l-4 18",
  help: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2.3c-1 .7-2 1-2 2.7m0 3h.01",
  arrow: "M5 12h14m-6-6 6 6-6 6",
  up: "M6 18 18 6M6 6h12v12",
  more: "m9 5 7 7-7 7",
  down: "m6 9 6 6 6-6",
  play: "M6 4l13 8-13 8z",
  copy: "M8 8h12v13H8zM15 5V3H3v13h2",
  close: "m6 6 12 12M6 18 18 6",
};
export function icon(name, size = 16) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" stroke="currentColor" fill="${name === "play" ? "currentColor" : "none"}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
}
export function esc(s) {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
