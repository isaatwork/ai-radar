@echo off
rem Double-click to start AI Radar and open it in your browser.
cd /d "%~dp0"
if not exist node_modules call npm install
start "" http://localhost:5173
npm start
