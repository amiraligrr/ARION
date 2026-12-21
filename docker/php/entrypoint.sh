#!/bin/sh
set -e

if [ "${ARION_SKIP_INSTALL:-0}" != "1" ]; then
    # Wait for the database to accept connections (up to ~60s), then migrate + seed owner.
    i=0
    until php bin/console migrate >/dev/null 2>&1; do
        i=$((i + 1))
        if [ "$i" -ge 30 ]; then
            echo "[arion] database not ready after 60s" >&2
            exit 1
        fi
        sleep 2
    done
    php bin/console install || true
fi

exec "$@"
