@echo off
rem Builds release\Nnwom-Setup-<version>.exe. See docs\DEVELOPERS.md.
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  echo First double-click start.bat once, then run this file again.
  echo.
  pause
  exit /b 1
)
".venv\Scripts\python.exe" packaging\build.py
echo.
pause
