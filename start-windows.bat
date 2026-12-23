@echo off
cd /d "%~dp0"
if not exist node_modules call npm install
start "Big Red server" cmd /k node server.js
timeout /t 4 /nobreak >nul
start "" msedge --kiosk http://localhost:8420/tv --edge-kiosk-type=fullscreen --autoplay-policy=no-user-gesture-required --user-data-dir="%LOCALAPPDATA%\BigRed\browser" --no-first-run
