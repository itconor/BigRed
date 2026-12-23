#!/bin/sh
# The machine the game runs on:
SERVER=${1:-192.168.0.78:8420}
cd "$(dirname "$0")" || exit 1
[ -d node_modules ] || npm install
node buzzers.js "$SERVER" &
BUZZ=$!
trap 'kill $BUZZ' EXIT
for b in chromium chromium-browser google-chrome; do
  command -v $b >/dev/null && { $b --kiosk --autoplay-policy=no-user-gesture-required --user-data-dir="$HOME/.bigred-browser" --no-first-run "http://$SERVER/tv"; exit; }
done
echo "Open http://$SERVER/tv in a browser"; wait
