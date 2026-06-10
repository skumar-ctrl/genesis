#!/usr/bin/env bash
# Compile the Genesis CLI from this workspace and expose it system-wide as `genesis`.
#
# This is the dev-loop way to use Genesis from anywhere on your machine before
# the packages are published to a registry. It compiles the four packages the
# CLI depends on, then runs `pnpm link --global` from packages/cli so the
# `genesis` binary is added to your pnpm global bin directory.
#
# After running this once, edit-and-recompile is enough — the symlink picks up
# changes on the next CLI invocation.
#
# Requires: pnpm 9+, Node 20+. Ensure pnpm's global bin dir is on PATH
# (run `pnpm setup` once if not — open a new shell afterwards).

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(dirname "$SCRIPT_DIR")"

# Ensure pnpm has PNPM_HOME set and its global bin dir is on PATH for this
# invocation. We don't try to persist anything in the user's shell rc here —
# that's bash/zsh/fish-specific and `pnpm setup` already handles it on Unix.
if [ -z "${PNPM_HOME:-}" ]; then
  if command -v pnpm >/dev/null 2>&1; then
    PNPM_BIN="$(pnpm bin -g 2>/dev/null || true)"
    if [ -n "$PNPM_BIN" ] && [ -d "$PNPM_BIN" ]; then
      export PNPM_HOME="$PNPM_BIN"
    fi
  fi
fi
if [ -n "${PNPM_HOME:-}" ]; then
  case ":$PATH:" in
    *":$PNPM_HOME:"*) ;;  # already on PATH
    *) export PATH="$PNPM_HOME:$PATH" ;;
  esac
fi

echo "=> Compiling packages..."
pnpm --filter @genesis/engine          compile
pnpm --filter @genesis/standards-core  compile
pnpm --filter @genesis/projen-genesis  compile
pnpm --filter @genesis/cli             compile

echo
echo "=> Linking @genesis/cli globally..."
cd "$REPO_ROOT/packages/cli"
pnpm link --global

echo
echo "=> Verifying..."
if ! command -v genesis >/dev/null 2>&1; then
  echo "WARNING: 'genesis' command not found on PATH." >&2
  echo "Run 'pnpm setup' and reopen your shell, then re-run this script." >&2
  exit 1
fi
echo "Found:  $(command -v genesis)"
echo "genesis --version: $(genesis --version)"

echo
echo "Done. Try: genesis --help, genesis doctor, genesis explain ARCH-001"
