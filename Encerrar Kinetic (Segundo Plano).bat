@echo off
chcp 65001 >nul
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0launcher\start-holyrics-kinetic.ps1" -StopOnly
if errorlevel 1 (
  echo.
  echo Nao foi possivel encerrar o servidor. Tente executar como Administrador.
  pause
  exit /b 1
)
echo.
timeout /t 3 >nul
