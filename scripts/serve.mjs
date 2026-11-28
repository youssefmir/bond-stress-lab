import { createServer } from "node:http";
import { readFile, realpath } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import curves from "../api/curves.js";

const root = fileURLToPath(new URL("../public", import.meta.url));
const types = {
  ".html": "text/html; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

export async function serve(request, response) {
  let pathname;
  try {
    pathname = decodeURIComponent(
      new URL(request.url, "http://localhost").pathname,
    );
  } catch {
    response.writeHead(400).end("Invalid path");
    return;
  }
  response.setHeader("X-Content-Type-Options", "nosniff");
  if (pathname === "/api/curves") {
    const adapter = {
      setHeader: (key, value) => response.setHeader(key, value),
      status(code) {
        response.statusCode = code;
        return this;
      },
      json(data) {
        response.setHeader("Content-Type", "application/json; charset=utf-8");
        response.end(JSON.stringify(data));
      },
    };
    await curves(request, adapter);
    return;
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD" }).end();
    return;
  }
  try {
    const local = pathname === "/" ? "index.html" : "." + pathname;
    const path = await realpath(resolve(root, local));
    if (!path.startsWith(root + sep)) {
      response.writeHead(404).end("Not found");
      return;
    }
    const contents = await readFile(path);
    response.writeHead(200, {
      "Content-Type": types[extname(path)] ?? "application/octet-stream",
      "Content-Length": contents.byteLength,
      "Cache-Control": "no-cache",
    });
    response.end(request.method === "HEAD" ? undefined : contents);
  } catch {
    response.writeHead(404).end("Not found");
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const port = Number(process.argv[2] ?? 4173);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error("Usage: node scripts/serve.mjs [port 1–65535]");
    process.exitCode = 1;
  } else {
    const server = createServer(serve);
    server.on("error", (error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
    server.listen(port, "127.0.0.1", () =>
      console.log(`Bond Stress Lab: http://127.0.0.1:${port}`),
    );
  }
}
