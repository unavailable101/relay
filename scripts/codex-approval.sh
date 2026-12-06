#!/usr/bin/env bash

set -euo pipefail
umask 077

RELAY_DIR="$HOME/.discord/relay"

cd "$RELAY_DIR"

export DOTENV_CONFIG_QUIET=true

exec "$RELAY_DIR/node_modules/.bin/tsx" \
    "$RELAY_DIR/src/scripts/codex-approval.ts"
