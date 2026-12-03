@echo off
chcp 65001 >nul
rem Doble clic UNA SOLA VEZ: instala todo lo que necesita el Panel de edicion.
cd /d "%~dp0"

echo.
echo   ================================================
echo    Instalando lo que necesita el Panel de edicion
echo   ================================================
echo    Tarda entre 10 y 20 minutos. No cierres esta ventana.
echo    Si Windows pregunta si permitis cambios, decile que Si.
echo.

where winget >nul 2>nul
if errorlevel 1 (
  echo   Falta "Instalador de aplicacion" de Microsoft.
  echo   Abri Microsoft Store, buscalo, actualizalo y volve a abrir este archivo.
  pause
  exit /b 1
)

set "W=winget install -e --silent --accept-source-agreements --accept-package-agreements"

echo   [1/5] Node.js...
%W% --id OpenJS.NodeJS.LTS

echo   [2/5] ffmpeg...
%W% --id Gyan.FFmpeg

echo   [3/5] Git (lo necesita Claude Code)...
%W% --id Git.Git

echo   [4/5] Python y Whisper (subtitulos)...
%W% --id Python.Python.3.12 --override "/quiet InstallAllUsers=0 PrependPath=1 Include_launcher=1"
py -3.12 -m pip install -U openai-whisper

echo   [5/5] Claude Code...
powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://claude.ai/install.ps1 | iex"

echo.
echo   Ultimo paso: iniciar sesion en Claude con tu cuenta.
echo   Se va a abrir una ventana de Claude. Segui los pasos (se abre el navegador)
echo   y cuando termines escribi  /exit  y apreta Enter.
echo.
pause
start "Claude" /wait "%USERPROFILE%\.local\bin\claude.exe"

echo.
echo   Listo! Desde ahora, para usar el panel abri "ABRIR PANEL (Windows).bat".
echo.
pause
