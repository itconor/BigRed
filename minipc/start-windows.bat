@echo off
rem The machine the game runs on:
set SERVER=192.168.0.78:8420
cd /d "%~dp0"
if not exist node_modules call npm install
start "Big Red buzzers" /min cmd /k node buzzers.js %SERVER%
start "" msedge --kiosk http://%SERVER%/tv --edge-kiosk-type=fullscreen --autoplay-policy=no-user-gesture-required --user-data-dir="%LOCALAPPDATA%\BigRed\browser" --no-first-run
