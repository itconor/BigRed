#!/bin/sh
cd "$(dirname "$0")" || exit 1
[ -d node_modules ] || ONNXRUNTIME_NODE_INSTALL_CUDA=skip npm install
node server.js &
SERVER=$!
trap 'kill $SERVER' EXIT
sleep 3
for b in chromium chromium-browser google-chrome; do
  command -v $b >/dev/null && { $b --kiosk --autoplay-policy=no-user-gesture-required --user-data-dir="$HOME/.bigred-browser" --no-first-run http://localhost:8420/tv; exit; }
done
echo "Open http://localhost:8420/tv in a browser"; wait $SERVER
