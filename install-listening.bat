@echo off
rem Double-click once to add free offline listening (Whisper) when running from
rem this folder. Needs internet. The installed app already has it.
setlocal
cd /d "%~dp0"
set "PY=.venv\Scripts\python.exe"

if not exist "%PY%" (
  echo First double-click start.bat once, then run this file again.
  echo.
  pause
  exit /b 1
)
echo Installing Whisper. This downloads a few hundred MB; please wait.
echo.
"%PY%" -m pip install --disable-pip-version-check -r backend\requirements-listen.txt
if errorlevel 1 goto failed
set "PYTHONPATH=backend"
"%PY%" -m app.listening.whisper download
if errorlevel 1 goto failed
echo.
echo Offline listening is ready. Close Nnwom and start it again.
echo.
pause
exit /b

:failed
echo.
echo Whisper was not installed. Check the internet connection and try again.
echo Everything else in Nnwom still works.
echo.
pause
exit /b 1
