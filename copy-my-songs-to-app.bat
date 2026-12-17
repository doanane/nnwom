@echo off
rem Copies the songs kept in this folder into the installed app.
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  echo First double-click start.bat once, then run this file again.
  echo.
  pause
  exit /b 1
)
".venv\Scripts\python.exe" backend\scripts\copy_to_app.py
echo.
pause
