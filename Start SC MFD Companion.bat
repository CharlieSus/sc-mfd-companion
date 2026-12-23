@echo off
title SC MFD Companion
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is needed to run SC MFD Companion.
  echo Install the LTS version from https://nodejs.org and run this file again.
  start "" https://nodejs.org
  pause
  exit /b 1
)

if not exist node_modules (
  echo First run: downloading what the app needs. This takes about a minute.
  call npm install --omit=dev --no-fund --no-audit
  if errorlevel 1 (
    echo.
    echo The download failed. Check your internet connection and run this file again.
    pause
    exit /b 1
  )
)

rem The app runs in a minimized window. Stop it from the SETUP page, or close that window.
start "SC MFD Companion" /min cmd /c "node src\index.js --open %* || pause"
