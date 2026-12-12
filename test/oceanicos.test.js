"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const test = require("node:test");

const {
  createSnapshot,
  inspectRepository,
  isGitRepository,
  listSnapshots,
} = require("../src/oceanic-core");
const { createServer } = require("../src/server");

function git(repo, args) {
  execFileSync("git", ["-C", repo, ...args], { stdio: "ignore" });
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

test("installer preserves host manifest and installs native runtime paths", (context) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "oceanicos-install-"));
  context.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const manifest = '{"name":"host-project","scripts":{"test":"host-test"}}\n';
  fs.writeFileSync(path.join(directory, "package.json"), manifest);

  const installer = path.join(__dirname, "..", "install.sh");
  execFileSync("sh", [installer, directory], { encoding: "utf8" });

  assert.equal(fs.readFileSync(path.join(directory, "package.json"), "utf8"), manifest);
  for (const relativePath of [
    ".github/copilot-instructions.md",
    ".cursorrules",
    "CLAUDE.md",
    "kernel/oceanicos.seed.md",
    "protocols/sync.schema.md",
    "src/oceanic-core.js",
    "src/server.js",
    "public/index.html",
    "cli/ocean-sync.js",
  ]) {
    assert.equal(fs.existsSync(path.join(directory, relativePath)), true, relativePath);
  }
});

test("HTTP API exposes health, state, snapshots, and sync", async (context) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "oceanicos-api-"));
  context.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  git(directory, ["init"]);
  git(directory, ["config", "user.email", "test@oceanicos.local"]);
  git(directory, ["config", "user.name", "OceanicOS Test"]);
  fs.writeFileSync(path.join(directory, "README.md"), "# Test\n");
  git(directory, ["add", "README.md"]);
  git(directory, ["commit", "-m", "initial"]);

  const server = createServer(directory);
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

test("HTTP server serves the dashboard", async () => {
  const server = createServer();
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
