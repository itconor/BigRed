#!/bin/sh
# Give the game's address once, such as 192.168.1.50:8420. It's kept in server.txt.
cd "$(dirname "$0")" || exit 1
SERVER=${1:-$(cat server.txt 2>/dev/null)}
if [ -z "$SERVER" ]; then
  printf 'Address of the game, such as 192.168.1.50:8420: '; read -r SERVER
  [ -n "$SERVER" ] || exit 1
fi
echo "$SERVER" > server.txt
[ -d node_modules ] || npm install
node buzzers.js "$SERVER" &
BUZZ=$!
trap 'kill $BUZZ' EXIT
for b in chromium chromium-browser google-chrome; do
  command -v $b >/dev/null && { $b --kiosk --autoplay-policy=no-user-gesture-required --user-data-dir="$HOME/.bigred-browser" --no-first-run "http://$SERVER/tv"; exit; }
done
echo "Open http://$SERVER/tv in a browser"; wait
