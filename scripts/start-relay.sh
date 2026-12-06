#!/usr/bin/env bash

set -euo pipefail
umask 077

RELAY_DIR="$HOME/.discord/relay"
RUNTIME_DIR="$RELAY_DIR/run"
LOCK_FILE="$RUNTIME_DIR/relay.lock"

cd "$RELAY_DIR"

mkdir -p "$RUNTIME_DIR"

if [[ -L "$RUNTIME_DIR" || ! -O "$RUNTIME_DIR" ]]; then
    echo "[Relay] Unsafe runtime directory." >&2
    exit 1
fi

chmod 700 "$RUNTIME_DIR"

if [[ -L "$LOCK_FILE" ]]; then
    echo "[Relay] Unsafe instance lock." >&2
    exit 1
fi

export DOTENV_CONFIG_QUIET=true

case "${1:-production}" in
    development)
        COMMAND=(
            "$RELAY_DIR/node_modules/.bin/tsx"
            watch
            "$RELAY_DIR/src/index.ts"
        )
        ;;

    production)
        COMMAND=(
            node
            "$RELAY_DIR/dist/index.js"
        )
        ;;

    *)
        echo "Usage: $0 [development|production]" >&2
        exit 1
        ;;
esac

exec 9>>"$LOCK_FILE"

if ! /usr/bin/flock -n 9; then
    echo "[Relay] Another Relay instance is already running." >&2
    exit 73
fi

export RELAY_INSTANCE_LOCKED=1

echo "[Relay] Instance lock acquired."

exec "${COMMAND[@]}"
