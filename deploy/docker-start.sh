#!/bin/sh
# Docker makes data/ for root when it isn't there yet, and the game doesn't run as root.
set -e
if [ "$(id -u)" = 0 ]; then
  mkdir -p /app/data
  if [ "$(stat -c %u /app/data)" = 0 ]; then chown -R node:node /app/data; fi
  # Run as whoever owns data/, so everything in it stays theirs.
  exec setpriv --reuid="$(stat -c %u /app/data)" --regid="$(stat -c %g /app/data)" --clear-groups "$@"
fi
exec "$@"
