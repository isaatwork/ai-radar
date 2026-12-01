@echo off
rem Double-click to start AI Radar. It opens in your browser once it's ready.
title AI Radar
cd /d "%~dp0"
if not exist node_modules call npm install
node --env-file-if-exists=.env src/server.js --open
pause
