@echo off
chcp 65001 >nul
rem Doble clic para desinstalar lo que instalo "INSTALAR (Windows).bat".
rem Pregunta antes de borrar cada cosa. Tus videos NO se tocan.
cd /d "%~dp0"
set "U=winget uninstall -e --silent --id"

echo.
echo   ============================================
echo    Desinstalar lo que usa el Panel de edicion
echo   ============================================
echo    Antes de seguir, cerra la ventana negra del panel si esta abierta.
echo    Te voy a preguntar por cada cosa. Si algun programa lo usas
echo    para otra cosa, contesta N y queda instalado.
echo.

choice /c SN /m "  Desinstalar Python y Whisper (subtitulos)?"
if not errorlevel 2 (
  %U% Python.Python.3.12
  rmdir /s /q "%USERPROFILE%\.cache\whisper" 2>nul
)

choice /c SN /m "  Desinstalar ffmpeg?"
if not errorlevel 2 %U% Gyan.FFmpeg

choice /c SN /m "  Desinstalar Node.js?"
if not errorlevel 2 %U% OpenJS.NodeJS.LTS

choice /c SN /m "  Desinstalar Git? (N si lo usas para otra cosa)"
if not errorlevel 2 %U% Git.Git

choice /c SN /m "  Desinstalar Claude Code?"
if errorlevel 2 goto fin
del /q "%USERPROFILE%\.local\bin\claude.exe" 2>nul
rmdir /s /q "%USERPROFILE%\.local\share\claude" 2>nul
choice /c SN /m "  Borrar tambien tus conversaciones y el inicio de sesion de Claude Code?"
if errorlevel 2 goto fin
rmdir /s /q "%USERPROFILE%\.claude" 2>nul
del /q "%USERPROFILE%\.claude.json" 2>nul

:fin
echo.
echo   Listo.
echo   Falta un solo paso, a mano: mandar a la Papelera esta carpeta del panel.
echo   OJO: adentro (en la carpeta "videos") estan tus videos editados y aprobados.
echo   Si los queres conservar, movelos a otro lado antes de borrar la carpeta.
echo.
pause
