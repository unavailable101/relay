#!/usr/bin/env bash

set -euo pipefail
umask 077

LOG_FILE="${1:?Missing log path}"
MAX_BYTES="${2:?Missing maximum size}"

LOCK_FILE="${LOG_FILE}.lock"

exec 9>>"$LOCK_FILE"

/usr/bin/flock -x -w 2 9

if [[ -L "$LOG_FILE" || -L "${LOG_FILE}.1" ]]; then
    echo "[Relay] Unsafe log path." >&2
    exit 1
fi

ENTRY="$(cat)"

ENTRY_BYTES="$(printf '%s\n' "$ENTRY" | wc -c)"

if (( ENTRY_BYTES > MAX_BYTES )); then
    exit 1
fi

if [[ -f "$LOG_FILE" ]]; then
    CURRENT_BYTES="$(stat -c %s "$LOG_FILE")"

    if (( CURRENT_BYTES + ENTRY_BYTES > MAX_BYTES )); then
        mv -f -- "$LOG_FILE" "${LOG_FILE}.1"
    fi
fi

printf '%s\n' "$ENTRY" >> "$LOG_FILE"
