@echo off
chcp 65001 >nul
title Holyrics Kinetic Lyrics
cd /d "%~dp0"

where node >nul 2>&1
if errorlevel 1 (
  echo.
  echo [ERRO] Node.js nao encontrado neste computador.
  echo Instale o Node.js v20+ em https://nodejs.org e tente novamente.
  echo.
  pause
  exit /b 1
)

REM Encerra eventual instancia anterior ouvindo na porta 3456 para aplicar atualizacoes
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":3456 " ^| findstr "LISTENING"') do (
  if not "%%a"=="0" (
    echo Encerrando instancia anterior do servidor - PID %%a
    taskkill /F /PID %%a >nul 2>&1
  )
)

echo Iniciando Holyrics Kinetic Lyrics...
echo Abrindo o Painel do Operador em http://localhost:3456/control ...
start "" /b cmd /c "ping -n 3 127.0.0.1 >nul & start http://localhost:3456/control"

node server\index.js
pause
