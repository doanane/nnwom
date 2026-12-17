@echo off
rem Starts Nnwom from this folder. Churches use the installed app instead.
setlocal
cd /d "%~dp0"
set "PY=.venv\Scripts\python.exe"

if not exist "%PY%" goto setup
"%PY%" -c "import fastapi, uvicorn, websockets, rapidfuzz, segno" >nul 2>&1
if errorlevel 1 goto setup
goto run

:setup
echo.
echo First-time setup. This takes a few minutes and is only needed once.
echo.
set "BASE=py -3"
%BASE% -c "import sys; sys.exit(sys.version_info < (3, 11))" >nul 2>&1
if errorlevel 1 set "BASE=python"
%BASE% -c "import sys; sys.exit(sys.version_info < (3, 11))" >nul 2>&1
if errorlevel 1 goto nopython
if exist .venv rmdir /s /q .venv
%BASE% -m venv .venv
if errorlevel 1 goto failed
rem A "wheels" folder allows setting up without the internet. See README.md.
if exist wheels (
  "%PY%" -m pip install --disable-pip-version-check --no-index --find-links wheels -r backend\requirements.txt
) else (
  "%PY%" -m pip install --disable-pip-version-check -r backend\requirements.txt
)
if errorlevel 1 goto failed

:run
set "PYTHONPATH=backend"
"%PY%" -m app %*
echo.
pause
exit /b

:nopython
echo Python 3.11 or newer was not found.
echo Install it from https://www.python.org/downloads/ and tick
echo "Add python.exe to PATH", then double-click start.bat again.
echo.
pause
exit /b 1

:failed
echo.
echo Setup did not finish. Check the internet connection and try again.
rem Remove the half-made folder so the next try starts clean.
if exist .venv rmdir /s /q .venv
echo.
pause
exit /b 1
