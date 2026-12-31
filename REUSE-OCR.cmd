@echo off
cd /d "%~dp0"
node reuse-engines.mjs --auto
if not errorlevel 1 goto done
node reuse-prompt.mjs
:done
pause
