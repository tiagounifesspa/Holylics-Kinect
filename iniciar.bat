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

node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 20 ? 0 : 1)"
if errorlevel 1 (
  echo.
  echo [ERRO] Sua versao do Node.js e anterior a v20.
  echo Atualize para Node.js v20+ em https://nodejs.org e tente novamente.
  echo.
  pause
  exit /b 1
)

set "HKL_PORT=3456"
for /f "usebackq delims=" %%p in (`node -e "try{const c=JSON.parse(require('fs').readFileSync('config.json','utf8'));console.log(c.port||3456)}catch{console.log(3456)}"`) do set "HKL_PORT=%%p"

REM Encerra eventual instancia anterior ouvindo na porta configurada para aplicar atualizacoes
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":%HKL_PORT% " ^| findstr "LISTENING"') do (
  if not "%%a"=="0" (
    echo Encerrando instancia anterior do servidor - PID %%a
    taskkill /F /PID %%a >nul 2>&1
  )
)

echo Iniciando Holyrics Kinetic Lyrics na porta %HKL_PORT%...
echo Abrindo o Painel do Operador em http://localhost:%HKL_PORT%/control ...
start "" /b powershell -NoProfile -Command "for($i=0;$i -lt 30;$i++){try{$r=Invoke-WebRequest -Uri 'http://127.0.0.1:%HKL_PORT%/api/state' -UseBasicParsing -TimeoutSec 1;if($r.StatusCode -eq 200){Start-Process 'http://localhost:%HKL_PORT%/control';break}}catch{};Start-Sleep -Milliseconds 250}"

node server\index.js
pause
