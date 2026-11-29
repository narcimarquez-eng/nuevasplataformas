@echo off
cd /d "%~dp0"
set "NODE_EXE=C:\Users\narci\.gemini\antigravity\scratch\_herramientas\node-v22.11.0-win-x64\node.exe"
if not exist "%NODE_EXE%" set "NODE_EXE=node"
start "" "http://127.0.0.1:4173/"
"%NODE_EXE%" scripts\servidor.mjs
pause
