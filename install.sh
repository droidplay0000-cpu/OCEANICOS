#!/usr/bin/env sh
set -eu

SOURCE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
TARGET=${1:-.}
RAW_BASE=${OCEANICOS_RAW_BASE:-https://raw.githubusercontent.com/droidplay0000-cpu/OCEANICOS/main}
LOCAL_SOURCE=0

if [ -f "$SOURCE/package.json" ] \
  && grep -Eq '"name"[[:space:]]*:[[:space:]]*"oceanicos"' "$SOURCE/package.json" \
  && [ -f "$SOURCE/src/local-store.js" ] \
  && [ -f "$SOURCE/adapters/.github/copilot-instructions.md" ]; then
  LOCAL_SOURCE=1
fi

install_file() {
  relative=$1
  destination=$2

  if [ "$LOCAL_SOURCE" -eq 1 ]; then
    if [ -f "$destination" ] && cmp -s "$SOURCE/$relative" "$destination"; then
      return
    fi
    cp "$SOURCE/$relative" "$destination"
  else
    curl -fsSL "$RAW_BASE/$relative" -o "$destination"
  fi
}

install_instruction() {
  relative=$1
  destination=$2
  marker=$3

  if [ -f "$destination" ] && ! grep -Fq "$marker" "$destination"; then
    printf 'Preserved existing instructions: %s\n' "$destination" >&2
    return
  fi

  install_file "$relative" "$destination"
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
install_instruction "adapters/.github/copilot-instructions.md" \
  "$TARGET/.github/copilot-instructions.md" "# OceanicOS Copilot Adapter"
install_file "prompts/sync.prompt.md" "$TARGET/prompts/sync.prompt.md"
install_instruction "adapters/.cursorrules" "$TARGET/.cursorrules" "# OceanicOS Adapter"
install_instruction "CLAUDE.md" "$TARGET/CLAUDE.md" "# OceanicOS Claude Code Adapter"
install_instruction "AGENTS.md" "$TARGET/AGENTS.md" "# OceanicOS Agent Instructions"
install_file "cli/ocean-sync.js" "$TARGET/cli/ocean-sync.js"
install_file "src/oceanic-core.js" "$TARGET/src/oceanic-core.js"
install_file "src/local-store.js" "$TARGET/src/local-store.js"
install_file "src/server.js" "$TARGET/src/server.js"
install_file "public/index.html" "$TARGET/public/index.html"
install_file "public/app.css" "$TARGET/public/app.css"
install_file "public/app.js" "$TARGET/public/app.js"

printf 'OceanicOS installed in %s\n' "$(CDPATH= cd -- "$TARGET" && pwd)"
