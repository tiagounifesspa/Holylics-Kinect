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
$PidFile = Join-Path $LogDir 'kinetic.pid'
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
      # Usa porta padrao se config.json estiver ilegivel
    }
  }
  return $defaultPort
}

function Test-IsKineticNodeProcess([int]$ProcId) {
  try {
    $p = Get-Process -Id $ProcId -ErrorAction SilentlyContinue
    if (-not $p) { return $false }
    if ($p.ProcessName -notmatch '^node(\.exe)?$') { return $false }
    try {
      $cim = Get-CimInstance Win32_Process -Filter "ProcessId=$ProcId" -ErrorAction SilentlyContinue
      if ($cim -and $cim.CommandLine) {
        return ($cim.CommandLine -match 'server[\\/]index\.js')
      }
    } catch {
      return $true
    }
    return $true
  } catch {
    return $false
  }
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
    $req = [System.Net.HttpWebRequest]::Create("http://127.0.0.1:$Port/api/state")
    $req.Method = 'GET'
    $req.Timeout = 2000
    $req.Proxy = $null
    $resp = $req.GetResponse()
    $code = [int]$resp.StatusCode
    $resp.Close()
    return ($code -eq 200)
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
    'D:\Holyrics\Holyrics.exe',
    (Join-Path $env:ProgramFiles 'Holyrics\Holyrics.exe'),
    (Join-Path ${env:ProgramFiles(x86)} 'Holyrics\Holyrics.exe'),
    (Join-Path $env:LOCALAPPDATA 'Holyrics\Holyrics.exe')
  )
  foreach ($c in $candidates) {
    if ($c -and (Test-Path $c)) {
      return $c
    }
  }
  # Busca em atalhos do Menu Iniciar / Area de Trabalho
  try {
    $wsh = New-Object -ComObject WScript.Shell
    $lnkDirs = @(
      [Environment]::GetFolderPath('Desktop'),
      [Environment]::GetFolderPath('CommonDesktopDirectory'),
      (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'),
      (Join-Path $env:ProgramData 'Microsoft\Windows\Start Menu\Programs')
    )
    foreach ($dir in $lnkDirs) {
      if (-not ($dir -and (Test-Path $dir))) { continue }
      $lnks = Get-ChildItem -Path $dir -Filter '*Holyrics*.lnk' -Recurse -ErrorAction SilentlyContinue
      foreach ($lnk in $lnks) {
        $target = $wsh.CreateShortcut($lnk.FullName).TargetPath
        if ($target -and (Test-Path $target) -and ($target -match 'Holyrics\.exe$')) {
          return $target
        }
      }
    }
  } catch {
    # Ignora falha ao ler atalhos
  }
  return $null
}

function Rotate-LogFile([string]$Path) {
  if (Test-Path $Path) {
    $prev = "$Path.prev"
    try {
      Move-Item -Path $Path -Destination $prev -Force -ErrorAction SilentlyContinue
    } catch {
      # Ignora se arquivo estiver em uso
    }
  }
}

$port = Get-KineticPort

if ($StopOnly) {
  $stoppedAny = $false
  $hadError = $false
  $candidatePids = @()

  if (Test-Path $PidFile) {
    try {
      $savedPid = [int](Get-Content -Path $PidFile -Raw).Trim()
      if ($savedPid -gt 0) { $candidatePids += $savedPid }
    } catch { }
  }
  foreach ($p in (Get-ListeningPidForPort -Port $port)) {
    if (-not ($candidatePids -contains $p)) { $candidatePids += $p }
  }

  if ($candidatePids.Count -eq 0) {
    Write-Host "[Kinetic] Nenhum servidor ativo encontrado na porta $port."
    Remove-Item -Path $PidFile -Force -ErrorAction SilentlyContinue
    exit 0
  }

  foreach ($procId in $candidatePids) {
    if (-not (Test-IsKineticNodeProcess -ProcId $procId)) {
      Write-Host "[Kinetic] PID $procId na porta $port nao pertence ao servidor Kinetic (ignorado por seguranca)."
      continue
    }
    try {
      Stop-Process -Id $procId -Force -ErrorAction Stop
      Write-Host "[Kinetic] Servidor encerrado (PID $procId, porta $port)."
      $stoppedAny = $true
    } catch {
      Write-Host "[Kinetic] Nao foi possivel encerrar PID ${procId}: $($_.Exception.Message)"
      $hadError = $true
    }
  }
  Remove-Item -Path $PidFile -Force -ErrorAction SilentlyContinue
  if ($hadError -and -not $stoppedAny) { exit 1 }
  exit 0
}

# 1. Garante que Node.js v20+ esta instalado
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
  Write-Host '[ERRO] Node.js nao encontrado neste computador. Instale o Node.js v20+ em https://nodejs.org.'
  exit 1
}

try {
  $nodeVerRaw = (& $nodeCmd.Source -v).Trim()
  $majorVer = [int]($nodeVerRaw -replace '^v', '' -split '\.')[0]
  if ($majorVer -lt 20) {
    Write-Host "[ERRO] Node.js $nodeVerRaw encontrado, mas o Holyrics Kinetic exige Node.js v20 ou superior."
    Write-Host 'Atualize em https://nodejs.org e tente novamente.'
    exit 1
  }
} catch {
  Write-Host '[AVISO] Nao foi possivel verificar a versao exata do Node.js.'
}

# 2. Sobe o servidor Kinetic silenciosamente em segundo plano se ainda nao estiver ativo
if (Test-KineticHealthy -Port $port) {
  Write-Host "[Kinetic] Servidor ja esta ativo em segundo plano (http://127.0.0.1:$port)."
} else {
  New-Item -ItemType Directory -Path $LogDir -Force | Out-Null
  $stdoutLog = Join-Path $LogDir 'kinetic-server.log'
  $stderrLog = Join-Path $LogDir 'kinetic-server-error.log'
  Rotate-LogFile $stdoutLog
  Rotate-LogFile $stderrLog

  Write-Host "[Kinetic] Iniciando servidor em segundo plano na porta $port..."
  $proc = Start-Process -FilePath $nodeCmd.Source `
    -ArgumentList "`"$ServerScript`"" `
    -WorkingDirectory $ProjectRoot `
    -WindowStyle Hidden `
    -PassThru `
    -RedirectStandardOutput $stdoutLog `
    -RedirectStandardError $stderrLog

  if ($proc -and $proc.Id) {
    Set-Content -Path $PidFile -Value $proc.Id -Encoding ASCII
  }

  $ready = $false
  for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Milliseconds 250
    if ($proc -and $proc.HasExited) {
      Write-Host "[ERRO] O servidor Kinetic encerrou imediatamente (codigo $($proc.ExitCode))."
      if (Test-Path $stderrLog) {
        $errText = Get-Content -Path $stderrLog -Raw -ErrorAction SilentlyContinue
        if ($errText) {
          Write-Host '--- Detalhe do erro (logs\kinetic-server-error.log) ---'
          Write-Host $errText.Trim()
        }
      }
      exit 1
    }
    if (Test-KineticHealthy -Port $port) {
      $ready = $true
      break
    }
  }

  if ($ready) {
    Write-Host "[Kinetic] Servidor pronto em http://127.0.0.1:$port (PID $($proc.Id))"
  } else {
    Write-Host '[ERRO] Tempo esgotado aguardando o servidor Kinetic responder. Consulte logs\kinetic-server-error.log.'
    exit 1
  }
}

# 3. Opcionalmente abre o painel /control no navegador
if ($OpenControl) {
  Start-Process "http://127.0.0.1:$port/control"
}

# 4. Abre o Holyrics automaticamente (sem duplicar se ja estiver rodando)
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
