@echo off
rem Give the game's address once, such as 192.168.1.50:8420. It's kept in server.txt.
cd /d "%~dp0"
set "SERVER=%~1"
if not defined SERVER if exist server.txt set /p SERVER=<server.txt
if not defined SERVER set /p "SERVER=Address of the game, such as 192.168.1.50:8420: "
if not defined SERVER exit /b 1
>server.txt echo %SERVER%
if not exist node_modules call npm install
start "Big Red buzzers" /min cmd /k node buzzers.js %SERVER%
start "" msedge --kiosk http://%SERVER%/tv --edge-kiosk-type=fullscreen --autoplay-policy=no-user-gesture-required --user-data-dir="%LOCALAPPDATA%\BigRed\browser" --no-first-run
