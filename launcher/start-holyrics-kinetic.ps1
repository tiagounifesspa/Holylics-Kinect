param(
  [switch]$StopOnly,
  [switch]$NoHolyrics,
  [switch]$OpenControl,
  [string]$HolyricsPath = $env:HOLYRICS_EXE
)

$ErrorActionPreference = 'Stop'

$ProjectRoot = Split-Path -Parent $PSScriptRoot
$ConfigPath = Join-Path $ProjectRoot 'config.json'
$LogDir = Join-Path $ProjectRoot 'logs'
$ServerScript = Join-Path $ProjectRoot 'server\index.js'

function Get-KineticPort {
  $defaultPort = 3456
  if ($env:PORT -and ($env:PORT -as [int])) {
    return [int]$env:PORT
  }
  if (Test-Path $ConfigPath) {
    try {
      $cfg = Get-Content -Path $ConfigPath -Raw -Encoding UTF8 | ConvertFrom-Json
      if ($cfg -and $cfg.port -and ($cfg.port -as [int])) {
        return [int]$cfg.port
      }
    } catch {
      # Usa porta padrão se config.json estiver ilegível
    }
  }
  return $defaultPort
}

function Get-ListeningPidForPort([int]$Port) {
  try {
    $conns = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
    if ($conns) {
      $pids = $conns | Select-Object -ExpandProperty OwningProcess -Unique | Where-Object { $_ -gt 0 }
      return @($pids)
    }
  } catch {
    # Fallback para netstat
  }
  $found = @()
  $lines = netstat -aon | Select-String -Pattern ":$Port\s+.*LISTENING\s+(\d+)$"
  foreach ($m in $lines) {
    $pidVal = [int]$m.Matches[0].Groups[1].Value
    if ($pidVal -gt 0 -and -not ($found -contains $pidVal)) {
      $found += $pidVal
    }
  }
  return $found
}

function Test-KineticHealthy([int]$Port) {
  try {
    $res = Invoke-WebRequest -Uri "http://127.0.0.1:$Port/api/state" -UseBasicParsing -TimeoutSec 2 -ErrorAction Stop
    return ($res.StatusCode -eq 200)
  } catch {
    return $false
  }
}

function Find-HolyricsExecutable([string]$ExplicitPath) {
  if ($ExplicitPath -and (Test-Path $ExplicitPath)) {
    return $ExplicitPath
  }
  $candidates = @(
    'C:\Holyrics\Holyrics.exe',
    (Join-Path $env:ProgramFiles 'Holyrics\Holyrics.exe'),
    (Join-Path ${env:ProgramFiles(x86)} 'Holyrics\Holyrics.exe'),
    (Join-Path $env:LOCALAPPDATA 'Holyrics\Holyrics.exe')
  )
  foreach ($c in $candidates) {
    if ($c -and (Test-Path $c)) {
      return $c
    }
  }
  return $null
}

$port = Get-KineticPort

if ($StopOnly) {
  $pids = Get-ListeningPidForPort -Port $port
  if (-not $pids -or $pids.Count -eq 0) {
    Write-Host "[Kinetic] Nenhum servidor ativo encontrado na porta $port."
    exit 0
  }
  foreach ($procId in $pids) {
    try {
      Stop-Process -Id $procId -Force -ErrorAction Stop
      Write-Host "[Kinetic] Servidor encerrado (PID $procId, porta $port)."
    } catch {
      Write-Host "[Kinetic] Nao foi possivel encerrar PID ${procId}: $($_.Exception.Message)"
    }
  }
  exit 0
}

# 1. Garante que Node.js está instalado
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
  Write-Host '[ERRO] Node.js nao encontrado neste computador. Instale o Node.js v20+ em https://nodejs.org.'
  exit 1
}

# 2. Sobe o servidor Kinetic silenciosamente em segundo plano se ainda não estiver ativo
if (Test-KineticHealthy -Port $port) {
  Write-Host "[Kinetic] Servidor ja esta ativo em segundo plano (http://127.0.0.1:$port)."
} else {
  New-Item -ItemType Directory -Path $LogDir -Force | Out-Null
  $stdoutLog = Join-Path $LogDir 'kinetic-server.log'
  $stderrLog = Join-Path $LogDir 'kinetic-server-error.log'

  Write-Host "[Kinetic] Iniciando servidor em segundo plano na porta $port..."
  Start-Process -FilePath $nodeCmd.Source `
    -ArgumentList "`"$ServerScript`"" `
    -WorkingDirectory $ProjectRoot `
    -WindowStyle Hidden `
    -RedirectStandardOutput $stdoutLog `
    -RedirectStandardError $stderrLog

  $ready = $false
  for ($i = 0; $i -lt 25; $i++) {
    Start-Sleep -Milliseconds 250
    if (Test-KineticHealthy -Port $port) {
      $ready = $true
      break
    }
  }

  if ($ready) {
    Write-Host "[Kinetic] Servidor pronto em http://127.0.0.1:$port"
  } else {
    Write-Host "[Kinetic] Aviso: servidor iniciou em segundo plano mas ainda esta carregando. Veja logs\kinetic-server-error.log se necessario."
  }
}

# 3. Opcionalmente abre o painel /control no navegador
if ($OpenControl) {
  Start-Process "http://127.0.0.1:$port/control"
}

# 4. Abre o Holyrics automaticamente (sem duplicar se já estiver rodando)
if (-not $NoHolyrics) {
  $holyricsProc = Get-Process -Name 'Holyrics' -ErrorAction SilentlyContinue
  if ($holyricsProc) {
    Write-Host '[Holyrics] O Holyrics ja esta aberto.'
  } else {
    $exe = Find-HolyricsExecutable -ExplicitPath $HolyricsPath
    if ($exe) {
      Write-Host "[Holyrics] Abrindo $exe ..."
      Start-Process -FilePath $exe -WorkingDirectory (Split-Path -Parent $exe)
    } else {
      Write-Host '[Holyrics] Executavel Holyrics.exe nao encontrado nos caminhos padrao.'
      Write-Host 'Defina a variavel HOLYRICS_EXE ou abra o Holyrics manualmente — o servidor Kinetic ja esta ativo em segundo plano.'
    }
  }
}
