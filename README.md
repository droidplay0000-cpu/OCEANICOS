# OCEANICOS

OceanicOS is a local-first AI workspace shell with portable agent instructions,
Git snapshots, a multi-workspace dashboard, and a loopback-only HTTP API.

## Install

From the host repository:

```sh
curl -fsSL https://raw.githubusercontent.com/droidplay0000-cpu/OCEANICOS/main/install.sh | sh
```

Or clone this repository and run:

```sh
./install.sh /path/to/target-repository
```

The injector preserves existing host `package.json` and agent instruction
files. Existing host instructions are left untouched for manual merging;
OceanicOS-managed adapters can be refreshed by rerunning the installer.

## Files

- `kernel/oceanicos.seed.md`: portable seed
- `kernel/oceanicos.full.md`: complete orchestrator specification
- `memory/anchors.md`: identity and architecture anchors
- `protocols/sync.schema.md`: lossless handoff format
- `adapters/.github/copilot-instructions.md`: Copilot adapter
- `prompts/sync.prompt.md`: VS Code Agent Mode sync prompt
- `adapters/.cursorrules`: Cursor, Windsurf, and Cline adapter
- `CLAUDE.md`: Claude Code adapter
- `AGENTS.md`: Codex-compatible agent instructions
- `cli/ocean-sync.js`: Git snapshot utility
- `install.sh`: repository injector

## Run

Requires Node.js 22.5 or later. From this repository run `npm start`; from an
injected repository run `node src/server.js`. Open
`http://127.0.0.1:8080`. The unauthenticated service only binds to loopback.
Set `PORT` to change the listening port; `HOST` may only be set to
`localhost`, `127.0.0.1`, or `::1`.

Workspace metadata is stored in built-in SQLite under `~/.oceanicos`. Override
the location with `OCEANICOS_DATA_DIR`; on POSIX the directory must be private
(mode `0700` or stricter), and the database is restricted to mode `0600`.

## Workspace and sync API

- `GET /api/health`
- `GET /api/state`
- `GET /api/workspaces`
- `POST /api/workspaces` with `{"path":"/path/to/git/repository"}`
- `POST /api/workspaces/active` with `{"id":"workspace-id"}`
- `DELETE /api/workspaces/:id` (removes only the registration; never repo files)
- `GET /api/snapshots`
- `GET /api/snapshots/:fileName`
- `POST /api/sync`

Use `/sync`, `/compress`, or `mirror/sync` to emit only the block in
`protocols/sync.schema.md`.

Create a Git snapshot directly:

```sh
node cli/ocean-sync.js /path/to/repository
```

## Agent adapters

The repo includes native instructions for Copilot, Cursor, Claude Code, and
Codex-compatible `AGENTS.md` agents. External integrations and hosted
multi-tenant SaaS remain deferred until their access and tenancy boundaries are
explicitly designed.