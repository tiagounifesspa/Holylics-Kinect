@echo off
chcp 65001 >nul
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0launcher\start-holyrics-kinetic.ps1" -StopOnly
echo.
timeout /t 3 >nul
