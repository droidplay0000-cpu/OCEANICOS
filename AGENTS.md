# OceanicOS Agent Instructions

- Read `memory/anchors.md` and the relevant `kernel/` guidance before changing the repository.
- Make the smallest complete change, preserve local conventions, and verify behavior with focused tests.
- Keep secrets out of source, avoid unrelated edits, and do not commit or merge unless explicitly asked.
- Keep local-only services bound to loopback unless authentication and remote access are explicitly designed.
- For `/sync`, `/compress`, `mirror/sync`, or a model handoff, emit only the block in `protocols/sync.schema.md`.