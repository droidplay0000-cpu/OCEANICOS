# OCEANICOS

OceanicOS is a portable, repository-local AI operating context: one sovereign
identity, one lossless sync format, and native adapter files for supported
coding agents.

## Install

From the host repository:

```sh
curl -fsSL https://raw.githubusercontent.com/droidplay0000-cpu/OCEANICOS/main/install.sh | sh
```

Or clone this repository and run:

```sh
./install.sh /path/to/target-repository
```

The injector copies the kernel, memory, protocol, adapters, CLI, and local web
stack into the target repository without overwriting its package manifest.

## Files

- `kernel/oceanicos.seed.md`: portable 90-token seed
- `kernel/oceanicos.full.md`: complete orchestrator specification
- `memory/anchors.md`: immutable identity and architecture
- `protocols/sync.schema.md`: lossless teleportation format
- `adapters/.github/copilot-instructions.md`: GitHub Copilot adapter
- `prompts/sync.prompt.md`: VS Code Agent Mode sync prompt
- `adapters/.cursorrules`: Cursor, Windsurf, Cline adapter
- `CLAUDE.md`: Claude Code adapter
- `cli/ocean-sync.js`: Git snapshot utility
- `install.sh`: one-command repository injector

## Sync

Create a lossless Git snapshot:

```sh
node cli/ocean-sync.js /path/to/repository
```

Use `/sync`, `/compress`, or `mirror/sync` to emit the exact `OCEANICOS::SYNC`
block defined in `protocols/sync.schema.md`.

## Run the local stack

From this repository, run `npm start`. In an injected repository, run
`node src/server.js` to avoid changing that repository's package scripts.

Open `http://127.0.0.1:8080`. Set `PORT` or `HOST` to override the listener.

The HTTP surface exposes:

- `GET /api/health`
- `GET /api/state`
- `GET /api/snapshots`
- `GET /api/snapshots/:fileName` (download a snapshot)
- `POST /api/sync`