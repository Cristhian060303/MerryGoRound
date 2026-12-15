@echo off
title Snow Globe Music Box - servidor local
cd /d "%~dp0"

where python >nul 2>nul
if %errorlevel%==0 (
  python servidor.py
  goto :fin
)

where py >nul 2>nul
if %errorlevel%==0 (
  py servidor.py
  goto :fin
)

where npx >nul 2>nul
if %errorlevel%==0 (
  start "" cmd /c "timeout /t 2 >nul & start http://localhost:8080/"
  npx --yes serve -l 8080 .
  goto :fin
)

echo.
echo No se encontro Python ni Node.js.
echo Instala Python desde https://www.python.org/downloads/ y vuelve a abrir este archivo.
echo.

:fin
pause
