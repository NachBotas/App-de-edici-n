@echo off
chcp 65001 >nul
rem Doble clic para abrir el Panel de edicion.
cd /d "%~dp0"
set "PATH=%USERPROFILE%\.local\bin;%PATH%"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   Todavia falta instalar lo que necesita el panel.
  echo   Abri primero el archivo "INSTALAR (Windows).bat".
  echo.
  pause
  exit /b 1
)

echo.
echo   Abriendo el Panel de edicion...
node server.js --abrir
pause
