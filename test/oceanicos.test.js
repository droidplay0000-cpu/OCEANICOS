"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const test = require("node:test");
const { LocalStore } = require("../src/local-store");

const {
  createSnapshot,
  inspectRepository,
  isGitRepository,
  listSnapshots,
} = require("../src/oceanic-core");
const { createServer, isLoopbackHost } = require("../src/server");

function git(repo, args) {
  execFileSync("git", ["-C", repo, ...args], { stdio: "ignore" });
}

function initializeRepository(directory) {
  fs.mkdirSync(directory, { recursive: true });
  git(directory, ["init"]);
  git(directory, ["config", "user.email", "test@oceanicos.local"]);
  git(directory, ["config", "user.name", "OceanicOS Test"]);
  fs.writeFileSync(path.join(directory, "README.md"), "# Test\n");
  git(directory, ["add", "README.md"]);
  git(directory, ["commit", "-m", "initial"]);
}

test("core rejects a directory that is not a Git repository", (context) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "oceanicos-"));
  context.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  assert.equal(isGitRepository(directory), false);
  assert.throws(
    () => inspectRepository(directory),
    (error) => error.code === "NOT_GIT_REPOSITORY",
  );
});

test("core inspects and snapshots a Git repository", (context) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "oceanicos-"));
  context.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  git(directory, ["init"]);
  git(directory, ["config", "user.email", "test@oceanicos.local"]);
  git(directory, ["config", "user.name", "OceanicOS Test"]);
  fs.writeFileSync(path.join(directory, "README.md"), "# Test\n");
  git(directory, ["add", "README.md"]);
  git(directory, ["commit", "-m", "initial"]);

  const state = inspectRepository(directory);
  assert.equal(state.clean, true);
  assert.equal(state.status.length, 0);

  const snapshot = createSnapshot(directory);
  assert.equal(fs.existsSync(snapshot.path), true);
  assert.equal(listSnapshots(directory).length, 1);
});

test("core preserves snapshots created in the same millisecond", (context) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "oceanicos-collision-"));
  context.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  git(directory, ["init"]);
  git(directory, ["config", "user.email", "test@oceanicos.local"]);
  git(directory, ["config", "user.name", "OceanicOS Test"]);
  fs.writeFileSync(path.join(directory, "README.md"), "# Test\n");
  git(directory, ["add", "README.md"]);
  git(directory, ["commit", "-m", "initial"]);

  const RealDate = global.Date;
  global.Date = class extends RealDate {
    constructor(...args) {
      super(...(args.length ? args : ["2026-12-12T13:00:00.000Z"]));
    }
  };
  try {
    const first = createSnapshot(directory);
    const second = createSnapshot(directory);
    assert.notEqual(first.fileName, second.fileName);
    assert.equal(listSnapshots(directory).length, 2);
  } finally {
    global.Date = RealDate;
  }
});

test("local workspace registry persists and switches active repositories", (context) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "oceanicos-store-"));
  context.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const firstRepo = path.join(directory, "first");
  const secondRepo = path.join(directory, "second");
  const dataDirectory = path.join(directory, "data");
  initializeRepository(firstRepo);
  initializeRepository(secondRepo);

  const store = new LocalStore(dataDirectory);
  const first = store.addWorkspace(firstRepo);
  const second = store.addWorkspace(secondRepo);
  store.activateWorkspace(second.id);
  if (process.platform !== "win32") {
    assert.equal(fs.statSync(dataDirectory).mode & 0o777, 0o700);
    assert.equal(fs.statSync(path.join(dataDirectory, "oceanicos.sqlite")).mode & 0o777, 0o600);
  }
  store.close();

  const reopened = new LocalStore(dataDirectory);
  try {
    assert.equal(reopened.getActiveWorkspace().path, secondRepo);
    assert.equal(reopened.listWorkspaces().length, 2);
    assert.equal(reopened.listWorkspaces().filter((workspace) => workspace.active).length, 1);
    assert.notEqual(first.id, second.id);
  } finally {
    reopened.close();
  }
});

test("removing the active workspace selects a fallback and keeps repo files", (context) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "oceanicos-remove-workspace-"));
  context.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const firstRepo = path.join(directory, "first");
  const secondRepo = path.join(directory, "second");
  const dataDirectory = path.join(directory, "data");
  initializeRepository(firstRepo);
  initializeRepository(secondRepo);

  const store = new LocalStore(dataDirectory);
  const first = store.addWorkspace(firstRepo);
  const second = store.addWorkspace(secondRepo);
  store.activateWorkspace(second.id);
  const result = store.removeWorkspace(second.id);
  assert.equal(result.removedWorkspace.id, second.id);
  assert.equal(result.activeWorkspace.id, first.id);
  assert.equal(fs.existsSync(path.join(secondRepo, "README.md")), true);
  assert.throws(
    () => store.removeWorkspace(first.id),
    (error) => error.code === "LAST_WORKSPACE",
  );
  store.close();
});

test("local store rejects an existing data directory with broad permissions", (context) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "oceanicos-permissions-"));
  context.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const dataDirectory = path.join(directory, "shared");
  fs.mkdirSync(dataDirectory, { mode: 0o755 });
  if (process.platform !== "win32") fs.chmodSync(dataDirectory, 0o755);

  assert.throws(
    () => new LocalStore(dataDirectory),
    (error) => error.code === "INSECURE_DATA_DIRECTORY",
  );
  if (process.platform !== "win32") {
    assert.equal(fs.statSync(dataDirectory).mode & 0o777, 0o755);
  }
});

test("local-first server only accepts explicit loopback bind addresses", () => {
  assert.equal(isLoopbackHost("127.0.0.1"), true);
  assert.equal(isLoopbackHost("localhost"), true);
  assert.equal(isLoopbackHost("::1"), true);
  assert.equal(isLoopbackHost("0.0.0.0"), false);
  assert.equal(isLoopbackHost("192.168.1.10"), false);
});

test("installer preserves host manifest and installs native runtime paths", (context) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "oceanicos-install-"));
  context.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const manifest = '{"name":"host-project","scripts":{"test":"host-test"}}\n';
  fs.writeFileSync(path.join(directory, "package.json"), manifest);

  const installer = path.join(__dirname, "..", "install.sh");
  execFileSync("sh", [installer, directory], { encoding: "utf8" });

  assert.equal(fs.readFileSync(path.join(directory, "package.json"), "utf8"), manifest);
  for (const relativePath of [
    "AGENTS.md",
    ".github/copilot-instructions.md",
    ".cursorrules",
    "CLAUDE.md",
    "kernel/oceanicos.seed.md",
    "protocols/sync.schema.md",
    "src/oceanic-core.js",
    "src/local-store.js",
    "src/server.js",
    "public/index.html",
    "cli/ocean-sync.js",
  ]) {
    assert.equal(fs.existsSync(path.join(directory, relativePath)), true, relativePath);
  }
});

test("installer preserves existing host agent instructions", (context) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "oceanicos-agent-preserve-"));
  context.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const existing = new Map([
    ["AGENTS.md", "Host Codex guidance\n"],
    [".cursorrules", "Host Cursor guidance\n"],
    ["CLAUDE.md", "Host Claude guidance\n"],
    [".github/copilot-instructions.md", "Host Copilot guidance\n"],
  ]);
  for (const [relativePath, contents] of existing) {
    const filePath = path.join(directory, relativePath);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, contents);
  }

  const installer = path.join(__dirname, "..", "install.sh");
  execFileSync("sh", [installer, directory], { encoding: "utf8" });
  for (const [relativePath, contents] of existing) {
    assert.equal(fs.readFileSync(path.join(directory, relativePath), "utf8"), contents);
  }
});

test("checked-in Copilot and Cursor adapters match injector templates", () => {
  const root = path.resolve(__dirname, "..");
  assert.equal(
    fs.readFileSync(path.join(root, ".github/copilot-instructions.md"), "utf8").trimEnd(),
    fs.readFileSync(path.join(root, "adapters/.github/copilot-instructions.md"), "utf8").trimEnd(),
  );
  assert.equal(
    fs.readFileSync(path.join(root, ".cursorrules"), "utf8").trimEnd(),
    fs.readFileSync(path.join(root, "adapters/.cursorrules"), "utf8").trimEnd(),
  );
});

test("standalone installer fetches canonical files despite target path collisions", (context) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "oceanicos-standalone-install-"));
  context.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const installerDirectory = path.join(directory, "installer");
  const targetDirectory = path.join(directory, "target");
  fs.mkdirSync(installerDirectory);
  fs.mkdirSync(path.join(targetDirectory, "kernel"), { recursive: true });

  const repositoryRoot = path.resolve(__dirname, "..");
  fs.copyFileSync(path.join(repositoryRoot, "install.sh"), path.join(installerDirectory, "install.sh"));
  fs.writeFileSync(
    path.join(targetDirectory, "kernel/oceanicos.seed.md"),
    "stale target content\n",
  );

  execFileSync(
    "sh",
    [path.join(installerDirectory, "install.sh"), targetDirectory],
    {
      env: {
        ...process.env,
        OCEANICOS_RAW_BASE: `file://${repositoryRoot}`,
      },
      encoding: "utf8",
    },
  );

  assert.equal(
    fs.readFileSync(path.join(targetDirectory, "kernel/oceanicos.seed.md"), "utf8"),
    fs.readFileSync(path.join(repositoryRoot, "kernel/oceanicos.seed.md"), "utf8"),
  );
  assert.equal(fs.existsSync(path.join(targetDirectory, "src/local-store.js")), true);
});

test("HTTP API exposes health, state, snapshots, and sync", async (context) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "oceanicos-api-"));
  context.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  initializeRepository(directory);

  const server = createServer(directory, { dataDirectory: path.join(directory, "data") });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const health = await fetch(`${baseUrl}/api/health`);
    assert.equal(health.status, 200);
    assert.equal((await health.json()).entity, "OceanicOS");

    const state = await fetch(`${baseUrl}/api/state`);
    assert.equal(state.status, 200);
    assert.equal((await state.json()).entity, "OceanicOS");

    const workspaceResponse = await fetch(`${baseUrl}/api/workspaces`);
    assert.equal(workspaceResponse.status, 200);
    const workspaceState = await workspaceResponse.json();
    assert.equal(workspaceState.workspaces.length, 1);
    assert.equal(workspaceState.workspaces[0].active, true);

    const secondRepo = path.join(directory, "second-workspace");
    initializeRepository(secondRepo);
    const addWorkspace = await fetch(`${baseUrl}/api/workspaces`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: secondRepo }),
    });
    assert.equal(addWorkspace.status, 201);
    const secondWorkspace = (await addWorkspace.json()).workspace;

    const activateWorkspace = await fetch(`${baseUrl}/api/workspaces/active`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: secondWorkspace.id }),
    });
    assert.equal(activateWorkspace.status, 200);
    const activeState = await fetch(`${baseUrl}/api/state`).then((response) => response.json());
    assert.equal(activeState.repository.repo, secondRepo);

    const sync = await fetch(`${baseUrl}/api/sync`, { method: "POST" });
    assert.equal(sync.status, 201);
    const snapshot = await sync.json();
    assert.equal(typeof snapshot.fileName, "string");

    const snapshots = await fetch(`${baseUrl}/api/snapshots`);
    assert.equal(snapshots.status, 200);
    assert.equal((await snapshots.json()).snapshots.length, 1);

    const download = await fetch(
      `${baseUrl}/api/snapshots/${encodeURIComponent(snapshot.fileName)}`,
    );
    assert.equal(download.status, 200);
    assert.match(download.headers.get("content-disposition"), /attachment/);
    assert.match(await download.text(), /OCEANICOS::GIT-SNAPSHOT/);

    const removeWorkspace = await fetch(
      `${baseUrl}/api/workspaces/${encodeURIComponent(secondWorkspace.id)}`,
      { method: "DELETE" },
    );
    assert.equal(removeWorkspace.status, 200);
    const removal = await removeWorkspace.json();
    assert.equal(removal.activeWorkspace.path, directory);
    assert.equal(fs.existsSync(path.join(secondRepo, "README.md")), true);

    const removeLastWorkspace = await fetch(
      `${baseUrl}/api/workspaces/${encodeURIComponent(workspaceState.activeWorkspace.id)}`,
      { method: "DELETE" },
    );
    assert.equal(removeLastWorkspace.status, 409);

    const traversal = await fetch(`${baseUrl}/api/snapshots/%2E%2E%2FREADME.md`);
    assert.equal(traversal.status, 404);
    const malformedName = await fetch(`${baseUrl}/api/snapshots/%`);
    assert.equal(malformedName.status, 400);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
});

test("HTTP server serves the dashboard", async (context) => {
  const dataDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "oceanicos-dashboard-"));
  context.after(() => fs.rmSync(dataDirectory, { recursive: true, force: true }));
  const server = createServer(path.join(__dirname, ".."), { dataDirectory });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/`);
    assert.equal(response.status, 200);
    assert.match(await response.text(), /OceanicOS/);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
});
