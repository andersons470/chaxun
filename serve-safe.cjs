const http = require("http");
const fs = require("fs");
const path = require("path");

const port = 18766;
const files = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/index.html", ["index.html", "text/html; charset=utf-8"]],
  ["/manifest.json", ["manifest.json", "application/json; charset=utf-8"]],
  ["/style.css", ["style.css", "text/css; charset=utf-8"]],
  ["/dashboard.js", ["dashboard.js", "text/javascript; charset=utf-8"]],
  ["/dashboard-core.mjs", ["dashboard-core.mjs", "text/javascript; charset=utf-8"]],
  ["/buyback-history.mjs", ["buyback-history.mjs", "text/javascript; charset=utf-8"]],
  ["/tp-marketing.mjs", ["tp-marketing.mjs", "text/javascript; charset=utf-8"]],
  ["/marketing-claim.mjs", ["marketing-claim.mjs", "text/javascript; charset=utf-8"]]
]);
const icon = "https://coresg-normal.trae.ai/api/ide/v1/text_to_image?prompt=" +
  encodeURIComponent("A polished gold geometric gift box emblem on a deep navy background, centered, clean professional fintech application icon, realistic metallic lighting, no text") +
  "&image_size=square";

http.createServer((req, res) => {
  if (req.headers.origin === "https://app.safe.global") {
    res.setHeader("Access-Control-Allow-Origin", "https://app.safe.global");
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.setHeader("Access-Control-Allow-Private-Network", "true");
  }
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") { res.writeHead(204).end(); return; }
  if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405).end(); return; }
  const pathname = new URL(req.url, "http://127.0.0.1").pathname;
  if (pathname === "/safe-icon") { res.writeHead(302, { Location: icon }).end(); return; }
  const file = files.get(pathname);
  if (!file) { res.writeHead(404).end(); return; }
  fs.readFile(path.join(__dirname, file[0]), (error, data) => {
    if (error) { res.writeHead(500).end(); return; }
    res.writeHead(200, { "Content-Type": file[1] });
    res.end(req.method === "HEAD" ? undefined : data);
  });
}).listen(port, "127.0.0.1", () => {
  process.stdout.write(`Safe 看板地址：http://127.0.0.1:${port}/\n`);
});
