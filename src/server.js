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
const { LocalStore } = require("./local-store");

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

async function readJsonBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 8192) {
      const error = new Error("Request body exceeds 8 KB");
      error.code = "BODY_TOO_LARGE";
      throw error;
    }
    chunks.push(chunk);
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    const error = new Error("Request body must be valid JSON");
    error.code = "INVALID_JSON";
    throw error;
  }
}

function isLoopbackHost(host) {
  return host === "localhost" || host === "127.0.0.1" || host === "::1";
}

function createServer(repository = ROOT, options = {}) {
  const repo = path.resolve(repository);
  const initialState = inspectRepository(repo);
  const store = new LocalStore(options.dataDirectory);
  store.addWorkspace(initialState.repo);

  const server = http.createServer(async (request, response) => {
    const url = new URL(request.url, "http://localhost");

    try {
      if (request.method === "GET" && url.pathname === "/api/health") {
        sendJson(response, 200, { status: "online", entity: "OceanicOS" });
        return;
      }

      if (request.method === "GET" && url.pathname === "/api/workspaces") {
        sendJson(response, 200, {
          workspaces: store.listWorkspaces(),
          activeWorkspace: store.getActiveWorkspace(),
        });
        return;
      }

      if (request.method === "POST" && url.pathname === "/api/workspaces") {
        const body = await readJsonBody(request);
        if (typeof body.path !== "string" || !body.path.trim() || body.path.length > 4096) {
          const error = new Error("Workspace path must be a non-empty path under 4096 characters");
          error.code = "INVALID_WORKSPACE_PATH";
          throw error;
        }
        const workspaceState = inspectRepository(body.path.trim());
        const workspace = store.addWorkspace(workspaceState.repo);
        sendJson(response, 201, { workspace });
        return;
      }

      if (request.method === "POST" && url.pathname === "/api/workspaces/active") {
        const body = await readJsonBody(request);
        if (typeof body.id !== "string") {
          const error = new Error("Workspace id must be a string");
          error.code = "INVALID_WORKSPACE_ID";
          throw error;
        }
        sendJson(response, 200, { activeWorkspace: store.activateWorkspace(body.id) });
        return;
      }

      if (request.method === "DELETE" && url.pathname.startsWith("/api/workspaces/")) {
        let id;
        try {
          id = decodeURIComponent(url.pathname.slice("/api/workspaces/".length));
        } catch {
          sendJson(response, 400, { error: "Invalid workspace id" });
          return;
        }
        if (!id || id.includes("/")) {
          sendJson(response, 400, { error: "Invalid workspace id" });
          return;
        }
        sendJson(response, 200, store.removeWorkspace(id));
        return;
      }

      const activeWorkspace = store.getActiveWorkspace();
      if (!activeWorkspace) throw new Error("No active workspace is registered");
      const activeRepo = activeWorkspace.path;

      if (request.method === "GET" && url.pathname === "/api/state") {
        sendJson(response, 200, {
          entity: "OceanicOS",
          law: "10^9 mind/water : 1 body/action/evolution",
          repository: inspectRepository(activeRepo),
          snapshots: listSnapshots(activeRepo),
        });
        return;
      }

      if (request.method === "POST" && url.pathname === "/api/sync") {
        const snapshot = createSnapshot(activeRepo);
        sendJson(response, 201, snapshot);
        return;
      }

      if (request.method === "GET" && url.pathname === "/api/snapshots") {
        sendJson(response, 200, { snapshots: listSnapshots(activeRepo) });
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
        const contents = readSnapshot(activeRepo, fileName);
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
          : error.code === "WORKSPACE_NOT_FOUND"
            ? 404
            : error.code === "LAST_WORKSPACE"
              ? 409
            : error.code === "BODY_TOO_LARGE"
              ? 413
              : ["INVALID_JSON", "INVALID_WORKSPACE_PATH", "INVALID_WORKSPACE_ID"].includes(error.code)
                ? 400
          : 500;
      sendJson(response, status, { error: error.message });
    }
  });
  server.on("close", () => store.close());
  return server;
}

if (require.main === module) {
  const port = Number.parseInt(process.env.PORT || "8080", 10);
  const host = process.env.HOST || "127.0.0.1";
  if (!isLoopbackHost(host)) {
    console.error("OceanicOS local-first mode only listens on localhost, 127.0.0.1, or ::1.");
    process.exitCode = 1;
  } else {
    const displayHost = host.includes(":") ? `[${host}]` : host;
    createServer().listen(port, host, () => {
      console.log(`OceanicOS listening at http://${displayHost}:${port}`);
    });
  }
}

module.exports = { createServer, isLoopbackHost };
