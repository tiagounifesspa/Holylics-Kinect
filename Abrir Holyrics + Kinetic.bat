@echo off
chcp 65001 >nul
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0launcher\start-holyrics-kinetic.ps1" %*
if errorlevel 1 (
  echo.
  echo Ocorreu um erro ao iniciar o Holyrics + Kinetic.
  pause
  exit /b 1
)
