"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const {
  createSnapshot,
  inspectRepository,
  listSnapshots,
  readSnapshot,
} = require("./oceanic-core");

const ROOT = path.resolve(__dirname, "..");
const PUBLIC_DIR = path.join(ROOT, "public");

const MIME_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
};

function sendJson(response, status, value) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(value));
}

function createServer(repository = ROOT) {
  const repo = path.resolve(repository);

  return http.createServer((request, response) => {
    const url = new URL(request.url, "http://localhost");

    try {
      if (request.method === "GET" && url.pathname === "/api/health") {
        sendJson(response, 200, { status: "online", entity: "OceanicOS" });
        return;
      }

      if (request.method === "GET" && url.pathname === "/api/state") {
        sendJson(response, 200, {
          entity: "OceanicOS",
          law: "10^9 mind/water : 1 body/action/evolution",
          repository: inspectRepository(repo),
          snapshots: listSnapshots(repo),
        });
        return;
      }

      if (request.method === "POST" && url.pathname === "/api/sync") {
        const snapshot = createSnapshot(repo);
        sendJson(response, 201, snapshot);
        return;
      }

      if (request.method === "GET" && url.pathname === "/api/snapshots") {
        sendJson(response, 200, { snapshots: listSnapshots(repo) });
        return;
      }

      if (request.method === "GET" && url.pathname.startsWith("/api/snapshots/")) {
        let fileName;
        try {
          fileName = decodeURIComponent(url.pathname.slice("/api/snapshots/".length));
        } catch {
          sendJson(response, 400, { error: "Invalid snapshot name" });
          return;
        }
        const contents = readSnapshot(repo, fileName);
        const downloadName = fileName.replace(/[^A-Za-z0-9._-]/g, "_");
        response.writeHead(200, {
          "Content-Type": "text/markdown; charset=utf-8",
          "Content-Disposition": `attachment; filename="${downloadName}"`,
          "Cache-Control": "no-store",
        });
        response.end(contents);
        return;
      }

      if (request.method !== "GET") {
        sendJson(response, 405, { error: "Method not allowed" });
        return;
      }

      const requested = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
      const filePath = path.resolve(PUBLIC_DIR, requested);
      if (filePath !== PUBLIC_DIR && !filePath.startsWith(`${PUBLIC_DIR}${path.sep}`)) {
        sendJson(response, 403, { error: "Forbidden" });
        return;
      }

      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        sendJson(response, 404, { error: "Not found" });
        return;
      }

      response.writeHead(200, {
        "Content-Type": MIME_TYPES[path.extname(filePath)] || "application/octet-stream",
        "Cache-Control": "no-cache",
      });
      fs.createReadStream(filePath).pipe(response);
    } catch (error) {
      const status = error.code === "NOT_GIT_REPOSITORY"
        ? 409
        : error.code === "SNAPSHOT_NOT_FOUND"
          ? 404
          : 500;
      sendJson(response, status, { error: error.message });
    }
  });
}

if (require.main === module) {
  const port = Number.parseInt(process.env.PORT || "8080", 10);
  const host = process.env.HOST || "127.0.0.1";
  createServer().listen(port, host, () => {
    console.log(`OceanicOS listening at http://${host}:${port}`);
  });
}

module.exports = { createServer };
