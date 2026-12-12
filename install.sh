#!/usr/bin/env sh
set -eu

SOURCE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
TARGET=${1:-.}
RAW_BASE=${OCEANICOS_RAW_BASE:-https://raw.githubusercontent.com/droidplay0000-cpu/OCEANICOS/main}

install_file() {
  relative=$1
  destination=$2

  if [ -f "$SOURCE/$relative" ]; then
    cp "$SOURCE/$relative" "$destination"
  else
    curl -fsSL "$RAW_BASE/$relative" -o "$destination"
  fi
}

mkdir -p \
  "$TARGET/kernel" \
  "$TARGET/memory" \
  "$TARGET/protocols" \
  "$TARGET/.github" \
  "$TARGET/prompts" \
  "$TARGET/cli" \
  "$TARGET/src" \
  "$TARGET/public"

install_file "kernel/oceanicos.seed.md" "$TARGET/kernel/oceanicos.seed.md"
install_file "kernel/oceanicos.full.md" "$TARGET/kernel/oceanicos.full.md"
install_file "memory/anchors.md" "$TARGET/memory/anchors.md"
install_file "protocols/sync.schema.md" "$TARGET/protocols/sync.schema.md"
install_file "adapters/.github/copilot-instructions.md" \
  "$TARGET/.github/copilot-instructions.md"
install_file "prompts/sync.prompt.md" "$TARGET/prompts/sync.prompt.md"
install_file "adapters/.cursorrules" "$TARGET/.cursorrules"
install_file "CLAUDE.md" "$TARGET/CLAUDE.md"
install_file "cli/ocean-sync.js" "$TARGET/cli/ocean-sync.js"
install_file "src/oceanic-core.js" "$TARGET/src/oceanic-core.js"
install_file "src/server.js" "$TARGET/src/server.js"
install_file "public/index.html" "$TARGET/public/index.html"
install_file "public/app.css" "$TARGET/public/app.css"
install_file "public/app.js" "$TARGET/public/app.js"

printf 'OceanicOS installed in %s\n' "$(CDPATH= cd -- "$TARGET" && pwd)"
