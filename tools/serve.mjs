// A small web server for working on KaagazKit. Only this computer can reach it.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml" };
const port = Number(process.env.PORT ?? 8080);
createServer(async (q, r) => {
  try {
    const path = normalize(join(root, decodeURIComponent(new URL(q.url, "http://x").pathname)));
    if (!path.startsWith(normalize(root)) || path.includes(`${sep}.`)) throw new Error("outside");
    const file = path.endsWith(sep) ? join(path, "index.html") : path;
    const data = await readFile(file);
    r.writeHead(200, { "Content-Type": `${types[extname(file)] ?? "application/octet-stream"}; charset=utf-8`, "Cache-Control": "no-store" }).end(data);
  } catch {
    r.writeHead(404).end("Not found");
  }
}).listen(port, "127.0.0.1", () => console.log(`KaagazKit is at http://127.0.0.1:${port}/  (Ctrl+C stops it)`));
