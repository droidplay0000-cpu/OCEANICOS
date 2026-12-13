"use strict";

const { randomUUID } = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

function defaultDataDirectory() {
  return process.env.OCEANICOS_DATA_DIR
    ? path.resolve(process.env.OCEANICOS_DATA_DIR)
    : path.join(os.homedir(), ".oceanicos");
}

class LocalStore {
  constructor(dataDirectory = defaultDataDirectory()) {
    this.dataDirectory = path.resolve(dataDirectory);
    fs.mkdirSync(this.dataDirectory, { recursive: true, mode: 0o700 });
    if (process.platform !== "win32" && (fs.statSync(this.dataDirectory).mode & 0o077) !== 0) {
      const error = new Error("OceanicOS data directory must be private (mode 0700 or stricter)");
      error.code = "INSECURE_DATA_DIRECTORY";
      throw error;
    }

    const databasePath = path.join(this.dataDirectory, "oceanicos.sqlite");
    this.database = new DatabaseSync(databasePath);
    if (process.platform !== "win32") fs.chmodSync(databasePath, 0o600);
    this.database.exec(`
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS workspaces (
        id TEXT PRIMARY KEY,
        path TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        created_at TEXT NOT NULL,
        last_opened_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);
  }

  addWorkspace(repositoryPath) {
    const resolvedPath = fs.realpathSync(repositoryPath);
    const now = new Date().toISOString();
    this.database.prepare(`
      INSERT INTO workspaces (id, path, name, created_at, last_opened_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(path) DO NOTHING
    `).run(randomUUID(), resolvedPath, path.basename(resolvedPath), now, now);

    const workspace = this.database.prepare(
      "SELECT id, path, name, created_at FROM workspaces WHERE path = ?",
    ).get(resolvedPath);
    if (!this.getActiveWorkspace()) this.activateWorkspace(workspace.id);
    return workspace;
  }

  listWorkspaces() {
    const active = this.getActiveWorkspace();
    return this.database.prepare(`
      SELECT id, path, name, created_at AS createdAt, last_opened_at AS lastOpenedAt
      FROM workspaces
      ORDER BY name COLLATE NOCASE, path
    `).all().map((workspace) => ({
      ...workspace,
      active: workspace.id === active?.id,
    }));
  }

  getActiveWorkspace() {
    return this.database.prepare(`
      SELECT workspaces.id, workspaces.path, workspaces.name
      FROM settings
      JOIN workspaces ON workspaces.id = settings.value
      WHERE settings.key = 'active_workspace'
    `).get();
  }

  activateWorkspace(id) {
    const workspace = this.database.prepare(
      "SELECT id, path, name FROM workspaces WHERE id = ?",
    ).get(id);
    if (!workspace) {
      const error = new Error("Workspace not found");
      error.code = "WORKSPACE_NOT_FOUND";
      throw error;
    }

    this.database.prepare(`
      INSERT INTO settings (key, value) VALUES ('active_workspace', ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `).run(workspace.id);
    this.database.prepare(
      "UPDATE workspaces SET last_opened_at = ? WHERE id = ?",
    ).run(new Date().toISOString(), workspace.id);
    return workspace;
  }

  removeWorkspace(id) {
    this.database.exec("BEGIN IMMEDIATE");
    try {
      const workspace = this.database.prepare(
        "SELECT id, path, name FROM workspaces WHERE id = ?",
      ).get(id);
      if (!workspace) {
        const error = new Error("Workspace not found");
        error.code = "WORKSPACE_NOT_FOUND";
        throw error;
      }

      const count = this.database.prepare(
        "SELECT COUNT(*) AS count FROM workspaces",
      ).get().count;
      if (count <= 1) {
        const error = new Error("The last workspace cannot be removed");
        error.code = "LAST_WORKSPACE";
        throw error;
      }

      const active = this.getActiveWorkspace();
      if (!active || active.id === workspace.id) {
        const fallback = this.database.prepare(`
          SELECT id FROM workspaces
          WHERE id != ?
          ORDER BY last_opened_at DESC, name COLLATE NOCASE
          LIMIT 1
        `).get(workspace.id);
        this.database.prepare(`
          INSERT INTO settings (key, value) VALUES ('active_workspace', ?)
          ON CONFLICT(key) DO UPDATE SET value = excluded.value
        `).run(fallback.id);
      }

      this.database.prepare("DELETE FROM workspaces WHERE id = ?").run(workspace.id);
      this.database.exec("COMMIT");
      return {
        removedWorkspace: workspace,
        activeWorkspace: this.getActiveWorkspace(),
      };
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
  }

  close() {
    this.database.close();
  }
}

module.exports = { LocalStore, defaultDataDirectory };