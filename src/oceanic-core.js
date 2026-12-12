"use strict";

const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

function git(repo, args) {
  return execFileSync("git", ["-C", repo, ...args], {
    encoding: "utf8",
  }).trim();
}

function isGitRepository(repo) {
  return fs.existsSync(path.join(repo, ".git"));
}

function inspectRepository(repo) {
  const resolved = path.resolve(repo);
  if (!isGitRepository(resolved)) {
    const error = new Error(`Not a Git repository: ${resolved}`);
    error.code = "NOT_GIT_REPOSITORY";
    throw error;
  }

  const status = git(resolved, ["status", "--porcelain"]);
  const branch = git(resolved, ["branch", "--show-current"]) || "DETACHED";
  const head = git(resolved, ["rev-parse", "HEAD"]);
  const dirtyEntries = status ? status.split("\n").filter(Boolean) : [];

  return {
    repo: resolved,
    branch,
    head,
    clean: dirtyEntries.length === 0,
    status: dirtyEntries,
  };
}

function createSnapshot(repo) {
  const state = inspectRepository(repo);
  const syncDir = path.join(state.repo, "sync");
  fs.mkdirSync(syncDir, { recursive: true });

  const timestamp = new Date().toISOString();
  const body = [
    "# OCEANICOS::GIT-SNAPSHOT",
    `TIME: ${timestamp}`,
    `BRANCH: ${state.branch}`,
    `HEAD: ${state.head}`,
    "STATUS:",
    state.status.length ? state.status.join("\n") : "CLEAR",
    "",
  ].join("\n");

  const timestampPrefix = timestamp.replace(/[:.]/g, "-");
  let suffix = 0;
  let fileName;
  let snapshotPath;
  while (true) {
    fileName = `${timestampPrefix}${suffix ? `-${suffix}` : ""}.md`;
    snapshotPath = path.join(syncDir, fileName);
    try {
      fs.writeFileSync(snapshotPath, body, { encoding: "utf8", flag: "wx" });
      break;
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      suffix += 1;
    }
  }

  return {
    path: snapshotPath,
    fileName,
    ...state,
  };
}

function listSnapshots(repo) {
  const resolved = path.resolve(repo);
  const syncDir = path.join(resolved, "sync");
  if (!fs.existsSync(syncDir)) return [];

  return fs.readdirSync(syncDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
    .map((entry) => {
      const fullPath = path.join(syncDir, entry.name);
      const stat = fs.statSync(fullPath);
      return {
        fileName: entry.name,
        path: fullPath,
        size: stat.size,
        modifiedAt: stat.mtime.toISOString(),
      };
    })
    .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
}

function readSnapshot(repo, fileName) {
  if (path.basename(fileName) !== fileName || !fileName.endsWith(".md")) {
    const error = new Error("Snapshot not found");
    error.code = "SNAPSHOT_NOT_FOUND";
    throw error;
  }

  const snapshot = listSnapshots(repo).find((entry) => entry.fileName === fileName);
  if (!snapshot) {
    const error = new Error("Snapshot not found");
    error.code = "SNAPSHOT_NOT_FOUND";
    throw error;
  }

  return fs.readFileSync(snapshot.path, "utf8");
}

module.exports = {
  createSnapshot,
  inspectRepository,
  isGitRepository,
  listSnapshots,
  readSnapshot,
};
