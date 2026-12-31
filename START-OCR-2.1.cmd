@echo off
setlocal
cd /d "%~dp0" || exit /b 1
where node.exe >nul 2>nul
if errorlevel 1 (
 echo Can Node.js 22 tro len.
 pause
 exit /b 1
)
node.exe server.mjs --static-test
if errorlevel 1 pause
