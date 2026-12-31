@echo off
cd /d "%~dp0"
where node >nul 2>nul || goto fail
where npm >nul 2>nul || goto fail
where tar >nul 2>nul || goto fail
echo One-time download of pinned open-source packages from npm. No document upload.
node prepare-engines.mjs
if errorlevel 1 goto fail
pause
exit /b 0
:fail
echo Setup not completed. Keep this output. Manual text capture remains available.
pause
exit /b 1
