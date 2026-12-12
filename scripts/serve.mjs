import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { allCases } from "../docs/lib/cases.js";
import { investigate, makeProvider } from "./investigate.mjs";

const port = Number(process.env.PORT ?? 4173);
const mode = process.argv[2] ?? "replay";
const provider = mode === "replay" ? null : makeProvider(mode);
const host = "127.0.0.1:" + port;
const types = {
  html: "text/html",
  css: "text/css",
  js: "text/javascript",
  svg: "image/svg+xml",
  json: "application/json",
};
let busy = false;
createServer(async (req, res) => {
  function reply(code, body, type = "text/plain") {
    res.writeHead(code, {
      "Content-Type": type + "; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
    });
    res.end(body);
  }
  if (req.headers.host !== host) return reply(403, "Use the loopback address.");
  const path = req.url.split("?")[0];
  if (req.method === "POST" && provider && path.startsWith("/investigate/")) {
    if (req.headers.origin !== "http://" + host || req.headers["x-investigate"] !== "run")
      return reply(403, "Only requests from this workspace are accepted.");
    const item = allCases.find((x) => path === "/investigate/" + x.ticket.id);
    if (!item) return reply(404, "Unknown ticket.");
    if (busy) return reply(429, "Another case is running.");
    busy = true;
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 90000);
    res.once("close", () => abort.abort());
    try {
      const trace = await investigate(item, provider, abort.signal);
      return reply(200, JSON.stringify(trace), types.json);
    } catch {
      return reply(502, "Could not complete the model run. Check the local server or provider settings.");
    } finally {
      clearTimeout(timer);
      busy = false;
    }
  }
  if (req.method !== "GET" && req.method !== "HEAD") return reply(405, "Unsupported request.");
  if (path === "/runtime.js")
    return reply(200, "export default " + JSON.stringify(provider?.kind ?? null) + ";", types.js);
  const file = path === "/" ? "/index.html" : path;
  if (!/^\/(lib\/)?[a-z0-9-]+\.(html|css|js|svg|json)$/.test(file)) return reply(404, "Not found.");
  try {
    const body = await readFile(new URL("../docs" + file, import.meta.url));
    reply(200, body, types[file.split(".").pop()]);
  } catch {
    reply(404, "Not found.");
  }
}).listen(port, "127.0.0.1", () => console.log("Settlement Investigator · " + mode + " · http://" + host));
