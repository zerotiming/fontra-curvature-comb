#!/usr/bin/env node
// Zero-dependency static server for the Curvature Comb plugin.
//
// Fontra's Plugin Manager can add a plugin by URL, for example
// http://localhost:8124. Fontra then fetches http://localhost:8124/plugin.json
// and imports http://localhost:8124/init.js. The editor itself usually runs on
// another port (for example http://localhost:8000), so every response carries
// permissive CORS headers to let the editor fetch and import these files.
//
// Usage: node serve.mjs [--port 8124] [--host 127.0.0.1]
//        npm run serve

import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));

const MIME_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".gif": "image/gif",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "*",
  "Cross-Origin-Resource-Policy": "cross-origin",
  "Cache-Control": "no-cache",
};

function printUsage() {
  console.log("Usage: node serve.mjs [--port <port>] [--host <host>]");
  console.log("  --port  Port to listen on (default 8124; 0 picks a free port)");
  console.log("  --host  Interface to bind to (default 127.0.0.1)");
}

function parseArgs(argv) {
  const options = { port: 8124, host: "127.0.0.1" };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--port" || arg === "-p") {
      options.port = Number(argv[++i]);
    } else if (arg === "--host") {
      options.host = argv[++i];
    } else if (arg === "--help" || arg === "-h") {
      printUsage();
      process.exit(0);
    } else {
      console.error(`Unknown argument: ${arg}`);
      printUsage();
      process.exit(2);
    }
  }
  if (!Number.isInteger(options.port) || options.port < 0 || options.port > 65535) {
    console.error("Invalid port. Use an integer between 0 and 65535.");
    process.exit(2);
  }
  if (!options.host) {
    console.error("Invalid host.");
    process.exit(2);
  }
  return options;
}

function sendText(request, response, status, text, extraHeaders = {}) {
  const body = Buffer.from(text + "\n", "utf8");
  response.writeHead(status, {
    ...CORS_HEADERS,
    "Content-Type": "text/plain; charset=utf-8",
    "Content-Length": body.length,
    ...extraHeaders,
  });
  if (request.method === "HEAD") {
    response.end();
  } else {
    response.end(body);
  }
}

function resolveRequestPath(requestUrl) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(requestUrl, "http://localhost").pathname);
  } catch (error) {
    return null;
  }
  const segments = pathname.split("/").filter(Boolean);
  if (segments.some((segment) => segment === ".." || segment.includes("\\") || segment.includes("\0"))) {
    return null;
  }
  const filePath = path.resolve(ROOT, ...segments);
  const relative = path.relative(ROOT, filePath);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    return null;
  }
  return filePath;
}

const { port, host } = parseArgs(process.argv.slice(2));

const server = http.createServer((request, response) => {
  if (request.method === "OPTIONS") {
    response.writeHead(204, CORS_HEADERS);
    response.end();
    return;
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    sendText(request, response, 405, "Method not allowed", { Allow: "GET, HEAD, OPTIONS" });
    return;
  }

  const filePath = resolveRequestPath(request.url);
  if (!filePath) {
    sendText(request, response, 400, "Bad request");
    return;
  }

  fs.stat(filePath, (statError, stat) => {
    if (statError || !stat.isFile()) {
      sendText(request, response, 404, "Not found");
      return;
    }
    const type = MIME_TYPES[path.extname(filePath).toLowerCase()] || "application/octet-stream";
    response.writeHead(200, {
      ...CORS_HEADERS,
      "Content-Type": type,
      "Content-Length": stat.size,
    });
    if (request.method === "HEAD") {
      response.end();
      return;
    }
    const stream = fs.createReadStream(filePath);
    stream.on("error", () => response.destroy());
    stream.pipe(response);
  });
});

server.on("error", (error) => {
  if (error.code === "EADDRINUSE") {
    console.error(`Port ${port} is already in use. Try: node serve.mjs --port 8125`);
  } else if (error.code === "EACCES") {
    console.error(`No permission to listen on ${host}:${port}.`);
  } else {
    console.error(error.message);
  }
  process.exit(1);
});

server.listen(port, host, () => {
  const address = server.address();
  const shownHost = host === "0.0.0.0" || host === "::" ? "localhost" : host;
  console.log(`Curvature Comb plugin served at http://${shownHost}:${address.port}`);
  console.log("Add this address in Fontra: Fontra menu -> Plugin Manager -> +");
  console.log("Press Ctrl+C to stop.");
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
