@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is required. No installation will be performed.
  pause
  exit /b 1
)
echo Stop all PKO 18821 servers before running checks. Tests use synthetic data only.
node --test tests/core.test.mjs tests/storage.test.mjs tests/server.test.mjs tests/document.test.mjs tests/attachments.test.mjs tests/workspace.test.mjs tests/study.test.mjs tests/courses.test.mjs tests/course-import.test.mjs tests/course-import-ui.test.mjs tests/research.test.mjs tests/daily.test.mjs tests/pwa.test.mjs tests/private-sync.test.mjs tests/sync-revisions.test.mjs tests/study-link.test.mjs tests/course-link.test.mjs tests/course-client.test.mjs tests/bundle-restore.test.mjs tests/knowledge-search.test.mjs tests/knowledge-search-ui.test.mjs tests/inventory.test.mjs tests/archive.test.mjs tests/note-archive.test.mjs tests/merge.test.mjs tests/cloud.test.mjs tests/home.test.mjs tests/learning.test.mjs tests/extras.test.mjs
if errorlevel 1 goto fail
node preview/vendor/storage/__tests__/checkpoint1.test.js
if errorlevel 1 goto fail
node preview/vendor/storage/__tests__/checkpoint2.test.js
if errorlevel 1 goto fail
node preview/vendor/storage/__tests__/checkpoint3_4.test.js
if errorlevel 1 goto fail
echo Checks completed. Browser UI acceptance is separate.
pause
exit /b 0
:fail
echo A check failed. Do not change PKO data or retry blindly.
pause
exit /b 1
