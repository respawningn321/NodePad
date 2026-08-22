@echo off
setlocal
cd /d "%~dp0"

REM One-step NodePad launch (Windows). Double-click this file, or run from a shell.
REM Prefers Node, then Python 3. Opens the default browser.
REM Default port is 5513 (see scripts/launch.mjs). Override with:
REM   launch.cmd --port 5513
REM   set NODEPAD_PORT=5513

where node >nul 2>&1
if %ERRORLEVEL% equ 0 (
  node "%~dp0scripts\launch.mjs" %*
  exit /b %ERRORLEVEL%
)

where python >nul 2>&1
if %ERRORLEVEL% equ 0 (
  python "%~dp0scripts\launch.py" %*
  exit /b %ERRORLEVEL%
)

where python3 >nul 2>&1
if %ERRORLEVEL% equ 0 (
  python3 "%~dp0scripts\launch.py" %*
  exit /b %ERRORLEVEL%
)

echo.
echo NodePad launch failed: no suitable runtime found.
echo.
echo Install one of:
echo   - Node.js  ^(https://nodejs.org^)  then re-run launch.cmd
echo   - Python 3 ^(https://www.python.org^) then re-run launch.cmd
echo.
echo Or serve manually from the repo root:
echo   python -m http.server 5513
echo   then open http://localhost:5513 in your browser
echo.
pause
exit /b 1
