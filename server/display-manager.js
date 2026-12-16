import fs from 'node:fs';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export const VALID_SCREEN_ROLES = Object.freeze(['stage', 'retorno']);

const OUTPUT_TECH_LABELS = Object.freeze({
  0: 'VGA',
  1: 'S-Video',
  2: 'Vídeo Composto',
  3: 'Vídeo Componente',
  4: 'DVI',
  5: 'HDMI',
  6: 'LVDS',
  8: 'D-Jpn',
  9: 'SDI',
  10: 'DisplayPort',
  11: 'DisplayPort (Interno)',
  12: 'UDI',
  13: 'UDI (Interno)',
  14: 'SDTV',
  15: 'Miracast / Sem Fio',
  16: 'Saída Virtual',
  2147483648: 'Tela Interna'
});

export function mapOutputTechnology(code) {
  const num = Number(code);
  if (!Number.isFinite(num)) return 'Saída de Vídeo';
  if (num < 0) return 'Saída de Vídeo';
  return OUTPUT_TECH_LABELS[num] || 'Saída de Vídeo';
}

export function normalizeDisplays(rawList) {
  const items = Array.isArray(rawList) ? rawList : (rawList && typeof rawList === 'object' ? [rawList] : []);
  const cleaned = items
    .filter(item => item && typeof item === 'object')
    .map((item, rawIdx) => {
      const id = String(item.id || item.DeviceName || `DISPLAY-${rawIdx + 1}`).trim();
      const isPrimary = Boolean(item.isPrimary ?? item.Primary);
      const x = Math.round(Number(item.x ?? item.X) || 0);
      const y = Math.round(Number(item.y ?? item.Y) || 0);
      const width = Math.max(320, Math.round(Number(item.width ?? item.Width) || 1920));
      const height = Math.max(240, Math.round(Number(item.height ?? item.Height) || 1080));
      const workX = Math.round(Number(item.workX ?? item.WorkX ?? x) || x);
      const workY = Math.round(Number(item.workY ?? item.WorkY ?? y) || y);
      const workWidth = Math.max(320, Math.round(Number(item.workWidth ?? item.WorkW ?? width) || width));
      const workHeight = Math.max(240, Math.round(Number(item.workHeight ?? item.WorkH ?? height) || height));
      const rawScale = Number(item.scaleFactor ?? item.ScaleFactor);
      const scaleFactor = Number.isFinite(rawScale) && rawScale >= 0.5 && rawScale <= 4
        ? Number(rawScale.toFixed(2))
        : 1;
      const rawHz = Math.round(Number(item.refreshHz ?? item.RefreshHz) || 0);
      const refreshHz = rawHz >= 24 && rawHz <= 480 ? rawHz : 60;
      const friendlyName = String(item.friendlyName ?? item.FriendlyName ?? '').trim();
      const connection = item.connection
        ? String(item.connection).trim()
        : mapOutputTechnology(item.outputTechnology ?? item.OutputTechnology);
      const isDuplicate = Boolean(item.isDuplicate ?? item.IsDuplicate);
      const gdiMatch = /DISPLAY(\d+)$/i.exec(id);
      const gdiNumber = gdiMatch ? Number.parseInt(gdiMatch[1], 10) : (rawIdx + 1);

      return {
        id,
        gdiNumber,
        isPrimary,
        isDuplicate,
        friendlyName,
        connection,
        x,
        y,
        width,
        height,
        workX,
        workY,
        workWidth,
        workHeight,
        scaleFactor,
        refreshHz
      };
    });

  // Ordenação determinística: Monitor principal primeiro, depois esquerda -> direita, topo -> base
  cleaned.sort((a, b) => {
    if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
    if (a.x !== b.x) return a.x - b.x;
    if (a.y !== b.y) return a.y - b.y;
    return a.id.localeCompare(b.id);
  });

  return cleaned.map((d, idx) => {
    const number = idx + 1;
    let shortName = d.friendlyName;
    if (!shortName) {
      shortName = d.connection === 'Tela Interna'
        ? 'Tela Interna'
        : (d.connection && d.connection !== 'Saída de Vídeo' ? `Saída ${d.connection}` : `Monitor ${number}`);
    }
    const detailParts = [];
    if (d.friendlyName && d.connection && d.connection !== 'Saída de Vídeo') {
      detailParts.push(d.connection);
    }
    detailParts.push(`${d.width}×${d.height}`);
    const label = `Tela ${number} — ${shortName} (${detailParts.join(' • ')})`;
    return {
      ...d,
      number,
      shortName,
      label
    };
  });
}

const WIN_PROBE_SCRIPT = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public class HklDisplayProbe {
  [DllImport("user32.dll")]
  static extern bool SetProcessDpiAwarenessContext(IntPtr value);
  [DllImport("user32.dll")]
  static extern bool SetProcessDPIAware();

  [DllImport("user32.dll")]
  static extern IntPtr MonitorFromPoint(POINT pt, uint dwFlags);

  [DllImport("shcore.dll")]
  static extern int GetDpiForMonitor(IntPtr hmonitor, int dpiType, out uint dpiX, out uint dpiY);

  [DllImport("user32.dll")]
  static extern int GetDisplayConfigBufferSizes(uint flags, out uint numPathArrayElements, out uint numModeInfoArrayElements);

  [DllImport("user32.dll")]
  static extern int QueryDisplayConfig(uint flags, ref uint numPathArrayElements, [Out] DISPLAYCONFIG_PATH_INFO[] pathArray,
    ref uint numModeInfoArrayElements, [Out] DISPLAYCONFIG_MODE_INFO[] modeInfoArray, IntPtr currentTopologyId);

  [DllImport("user32.dll")]
  static extern int DisplayConfigGetDeviceInfo(ref DISPLAYCONFIG_SOURCE_DEVICE_NAME deviceName);

  [DllImport("user32.dll")]
  static extern int DisplayConfigGetDeviceInfo(ref DISPLAYCONFIG_TARGET_DEVICE_NAME deviceName);

  const uint QDC_ONLY_ACTIVE_PATHS = 2;
  const uint MONITOR_DEFAULTTONEAREST = 2;

  [StructLayout(LayoutKind.Sequential)]
  public struct POINT { public int X; public int Y; }

  [StructLayout(LayoutKind.Sequential)]
  struct LUID { public uint LowPart; public int HighPart; }

  [StructLayout(LayoutKind.Sequential)]
  struct DISPLAYCONFIG_RATIONAL { public uint Numerator; public uint Denominator; }

  [StructLayout(LayoutKind.Sequential)]
  struct DISPLAYCONFIG_PATH_SOURCE_INFO {
    public LUID adapterId;
    public uint id;
    public uint modeInfoIdx;
    public uint statusFlags;
  }

  [StructLayout(LayoutKind.Sequential)]
  struct DISPLAYCONFIG_PATH_TARGET_INFO {
    public LUID adapterId;
    public uint id;
    public uint modeInfoIdx;
    public uint outputTechnology;
    public uint rotation;
    public uint scaling;
    public DISPLAYCONFIG_RATIONAL refreshRate;
    public uint scanLineOrdering;
    [MarshalAs(UnmanagedType.Bool)]
    public bool targetAvailable;
    public uint statusFlags;
  }

  [StructLayout(LayoutKind.Sequential)]
  struct DISPLAYCONFIG_PATH_INFO {
    public DISPLAYCONFIG_PATH_SOURCE_INFO sourceInfo;
    public DISPLAYCONFIG_PATH_TARGET_INFO targetInfo;
    public uint flags;
  }

  [StructLayout(LayoutKind.Sequential)]
  struct DISPLAYCONFIG_MODE_INFO {
    public uint infoType;
    public uint id;
    public LUID adapterId;
    [MarshalAs(UnmanagedType.ByValArray, SizeConst = 48)]
    public byte[] data;
  }

  [StructLayout(LayoutKind.Sequential)]
  struct DISPLAYCONFIG_DEVICE_INFO_HEADER {
    public uint type;
    public uint size;
    public LUID adapterId;
    public uint id;
  }

  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct DISPLAYCONFIG_SOURCE_DEVICE_NAME {
    public DISPLAYCONFIG_DEVICE_INFO_HEADER header;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)]
    public string viewGdiDeviceName;
  }

  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct DISPLAYCONFIG_TARGET_DEVICE_NAME {
    public DISPLAYCONFIG_DEVICE_INFO_HEADER header;
    public uint flags;
    public uint outputTechnology;
    public ushort edidManufactureId;
    public ushort edidProductCodeId;
    public uint connectorInstance;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 64)]
    public string monitorFriendlyDeviceName;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)]
    public string monitorDevicePath;
  }

  public class TargetMeta {
    public string GdiName;
    public string FriendlyName;
    public uint OutputTechnology;
    public int RefreshHz;
    public bool IsDuplicate;
  }

  public static void EnableDpi() {
    try { if (!SetProcessDpiAwarenessContext(new IntPtr(-4))) SetProcessDPIAware(); }
    catch { try { SetProcessDPIAware(); } catch {} }
  }

  public static double GetScaleAt(int cx, int cy) {
    try {
      var pt = new POINT { X = cx, Y = cy };
      IntPtr hmon = MonitorFromPoint(pt, MONITOR_DEFAULTTONEAREST);
      uint dx = 96, dy = 96;
      if (hmon != IntPtr.Zero && GetDpiForMonitor(hmon, 0, out dx, out dy) == 0 && dx >= 48) {
        return Math.Round((double)dx / 96.0, 2);
      }
    } catch {}
    return 1.0;
  }

  public static Dictionary<string, TargetMeta> GetDisplayMeta() {
    var map = new Dictionary<string, TargetMeta>(StringComparer.OrdinalIgnoreCase);
    try {
      uint pathCount, modeCount;
      if (GetDisplayConfigBufferSizes(QDC_ONLY_ACTIVE_PATHS, out pathCount, out modeCount) != 0) return map;
      var paths = new DISPLAYCONFIG_PATH_INFO[pathCount];
      var modes = new DISPLAYCONFIG_MODE_INFO[modeCount];
      if (QueryDisplayConfig(QDC_ONLY_ACTIVE_PATHS, ref pathCount, paths, ref modeCount, modes, IntPtr.Zero) != 0) return map;

      for (int i = 0; i < pathCount; i++) {
        var src = new DISPLAYCONFIG_SOURCE_DEVICE_NAME();
        src.header.type = 1;
        src.header.size = (uint)Marshal.SizeOf(typeof(DISPLAYCONFIG_SOURCE_DEVICE_NAME));
        src.header.adapterId = paths[i].sourceInfo.adapterId;
        src.header.id = paths[i].sourceInfo.id;
        if (DisplayConfigGetDeviceInfo(ref src) != 0) continue;

        var tgt = new DISPLAYCONFIG_TARGET_DEVICE_NAME();
        tgt.header.type = 2;
        tgt.header.size = (uint)Marshal.SizeOf(typeof(DISPLAYCONFIG_TARGET_DEVICE_NAME));
        tgt.header.adapterId = paths[i].targetInfo.adapterId;
        tgt.header.id = paths[i].targetInfo.id;
        string friendly = "";
        uint tech = paths[i].targetInfo.outputTechnology;
        if (DisplayConfigGetDeviceInfo(ref tgt) == 0) {
          friendly = (tgt.monitorFriendlyDeviceName ?? "").Trim();
          tech = tgt.outputTechnology;
        }

        int hz = 60;
        if (paths[i].targetInfo.refreshRate.Denominator > 0) {
          hz = (int)Math.Round((double)paths[i].targetInfo.refreshRate.Numerator / paths[i].targetInfo.refreshRate.Denominator);
        }

        string gdi = (src.viewGdiDeviceName ?? "").Trim();
        if (string.IsNullOrEmpty(gdi)) continue;

        if (!map.ContainsKey(gdi)) {
          map[gdi] = new TargetMeta {
            GdiName = gdi,
            FriendlyName = friendly,
            OutputTechnology = tech,
            RefreshHz = hz,
            IsDuplicate = false
          };
        } else {
          map[gdi].IsDuplicate = true;
          if (!string.IsNullOrEmpty(friendly) && !map[gdi].FriendlyName.Contains(friendly)) {
            map[gdi].FriendlyName = string.IsNullOrEmpty(map[gdi].FriendlyName) ? friendly : (map[gdi].FriendlyName + " + " + friendly);
          }
        }
      }
    } catch {}
    return map;
  }
}
"@
[HklDisplayProbe]::EnableDpi()
$meta = [HklDisplayProbe]::GetDisplayMeta()
$result = @([System.Windows.Forms.Screen]::AllScreens | ForEach-Object {
  $m = if ($meta.ContainsKey($_.DeviceName)) { $meta[$_.DeviceName] } else { $null }
  $cx = $_.Bounds.X + [int]($_.Bounds.Width / 2)
  $cy = $_.Bounds.Y + [int]($_.Bounds.Height / 2)
  $scale = [HklDisplayProbe]::GetScaleAt($cx, $cy)
  [PSCustomObject]@{
    DeviceName = $_.DeviceName
    Primary = $_.Primary
    X = $_.Bounds.X
    Y = $_.Bounds.Y
    Width = $_.Bounds.Width
    Height = $_.Bounds.Height
    WorkX = $_.WorkingArea.X
    WorkY = $_.WorkingArea.Y
    WorkW = $_.WorkingArea.Width
    WorkH = $_.WorkingArea.Height
    ScaleFactor = $scale
    FriendlyName = if ($m) { $m.FriendlyName } else { "" }
    OutputTechnology = if ($m) { $m.OutputTechnology } else { -1 }
    RefreshHz = if ($m) { $m.RefreshHz } else { 60 }
    IsDuplicate = if ($m) { $m.IsDuplicate } else { $false }
  }
})
ConvertTo-Json -InputObject $result -Compress
`.trim();

const WIN_IDENTIFY_SCRIPT = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class HklIdDpi {
  [DllImport("user32.dll")]
  static extern bool SetProcessDpiAwarenessContext(IntPtr value);
  [DllImport("user32.dll")]
  static extern bool SetProcessDPIAware();
  public static void Enable() {
    try { if (!SetProcessDpiAwarenessContext(new IntPtr(-4))) SetProcessDPIAware(); }
    catch { try { SetProcessDPIAware(); } catch {} }
  }
}
"@
[HklIdDpi]::Enable()

$raw = $env:HKL_IDENTIFY_JSON
if (-not $raw) { exit 0 }
$items = @($raw | ConvertFrom-Json)
if ($items.Count -eq 0) { exit 0 }

$forms = New-Object System.Collections.ArrayList
foreach ($item in $items) {
  $w = [Math]::Min(540, [Math]::Max(340, [int]($item.width * 0.30)))
  $h = [Math]::Min(310, [Math]::Max(220, [int]($item.height * 0.28)))
  $fx = [int]($item.x + (($item.width - $w) / 2))
  $fy = [int]($item.y + (($item.height - $h) / 2))

  $form = New-Object System.Windows.Forms.Form
  $form.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::None
  $form.StartPosition = [System.Windows.Forms.FormStartPosition]::Manual
  $form.Location = New-Object System.Drawing.Point($fx, $fy)
  $form.Size = New-Object System.Drawing.Size($w, $h)
  $form.TopMost = $true
  $form.ShowInTaskbar = $false
  $form.BackColor = [System.Drawing.Color]::FromArgb(14, 18, 28)
  $form.Opacity = 0.94

  $borderColor = [System.Drawing.Color]::FromArgb(229, 25, 45)
  if ($item.accentHex -eq 'emerald') { $borderColor = [System.Drawing.Color]::FromArgb(16, 185, 129) }
  elseif ($item.accentHex -eq 'blue') { $borderColor = [System.Drawing.Color]::FromArgb(59, 130, 246) }

  $panel = New-Object System.Windows.Forms.Panel
  $panel.Dock = [System.Windows.Forms.DockStyle]::Fill
  $panel.BackColor = [System.Drawing.Color]::FromArgb(14, 18, 28)
  $panel.Padding = New-Object System.Windows.Forms.Padding(16)
  $panel.Tag = $borderColor
  $panel.Add_Paint({
    param($s, $e)
    $pen = New-Object System.Drawing.Pen($s.Tag, 4)
    $e.Graphics.DrawRectangle($pen, 2, 2, $s.Width - 5, $s.Height - 5)
    $pen.Dispose()
  })

  $lblNum = New-Object System.Windows.Forms.Label
  $lblNum.Text = [string]$item.number
  $lblNum.ForeColor = [System.Drawing.Color]::White
  $lblNum.Font = New-Object System.Drawing.Font("Segoe UI", 74, [System.Drawing.FontStyle]::Bold)
  $lblNum.TextAlign = [System.Drawing.ContentAlignment]::MiddleCenter
  $lblNum.Dock = [System.Windows.Forms.DockStyle]::Top
  $lblNum.Height = [int]($h * 0.52)

  $lblName = New-Object System.Windows.Forms.Label
  $lblName.Text = [string]$item.title
  $lblName.ForeColor = [System.Drawing.Color]::FromArgb(226, 232, 240)
  $lblName.Font = New-Object System.Drawing.Font("Segoe UI", 14, [System.Drawing.FontStyle]::Bold)
  $lblName.TextAlign = [System.Drawing.ContentAlignment]::MiddleCenter
  $lblName.Dock = [System.Windows.Forms.DockStyle]::Top
  $lblName.Height = 34

  $lblSub = New-Object System.Windows.Forms.Label
  $lblSub.Text = [string]$item.subtitle
  $lblSub.ForeColor = [System.Drawing.Color]::FromArgb(148, 163, 184)
  $lblSub.Font = New-Object System.Drawing.Font("Segoe UI", 11, [System.Drawing.FontStyle]::Regular)
  $lblSub.TextAlign = [System.Drawing.ContentAlignment]::MiddleCenter
  $lblSub.Dock = [System.Windows.Forms.DockStyle]::Fill

  $closeAll = {
    foreach ($f in $forms) { try { $f.Close() } catch {} }
  }
  $form.Add_Click($closeAll)
  $panel.Add_Click($closeAll)
  $lblNum.Add_Click($closeAll)
  $lblName.Add_Click($closeAll)
  $lblSub.Add_Click($closeAll)

  $panel.Controls.Add($lblSub)
  $panel.Controls.Add($lblName)
  $panel.Controls.Add($lblNum)
  $form.Controls.Add($panel)
  [void]$forms.Add($form)
  $form.Show()
}

$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 4200
$timer.Add_Tick({
  $timer.Stop()
  foreach ($f in $forms) { try { $f.Close() } catch {} }
  [System.Windows.Forms.Application]::ExitThread()
})
$timer.Start()
[System.Windows.Forms.Application]::Run()
`.trim();

const WIN_VERIFY_PLACE_SCRIPT = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class HklWinMove {
  [DllImport("user32.dll")]
  static extern bool SetProcessDpiAwarenessContext(IntPtr value);
  [DllImport("user32.dll")]
  static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")]
  public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);
  [DllImport("user32.dll")]
  public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")]
  public static extern bool PostMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);
  public static void EnableDpi() {
    try { if (!SetProcessDpiAwarenessContext(new IntPtr(-4))) SetProcessDPIAware(); }
    catch { try { SetProcessDPIAware(); } catch {} }
  }
}
"@
[HklWinMove]::EnableDpi()

$targetPid = [int]$env:HKL_WIN_PID
$targetDev = [string]$env:HKL_TARGET_DEV
$tx = [int]$env:HKL_TARGET_X
$ty = [int]$env:HKL_TARGET_Y
$tw = [int]$env:HKL_TARGET_W
$th = [int]$env:HKL_TARGET_H
$isFs = ($env:HKL_TARGET_FS -eq '1')

$hwnd = [IntPtr]::Zero
for ($i = 0; $i -lt 24; $i++) {
  Start-Sleep -Milliseconds 150
  try {
    $p = Get-Process -Id $targetPid -ErrorAction SilentlyContinue
    if (-not $p) { break }
    $p.Refresh()
    if ($p.MainWindowHandle -ne [IntPtr]::Zero) {
      $hwnd = $p.MainWindowHandle
      break
    }
  } catch { break }
}

if ($hwnd -eq [IntPtr]::Zero) { exit 0 }

$currentScreen = [System.Windows.Forms.Screen]::FromHandle($hwnd)
if ($currentScreen -and $currentScreen.DeviceName -ne $targetDev) {
  if ($isFs) {
    # Sai do fullscreen atual (F11), move para o monitor destino e reativa fullscreen
    [HklWinMove]::PostMessage($hwnd, 0x0100, [IntPtr]0x7A, [IntPtr]::Zero) | Out-Null
    Start-Sleep -Milliseconds 180
  }
  [HklWinMove]::ShowWindow($hwnd, 9) | Out-Null
  [HklWinMove]::SetWindowPos($hwnd, [IntPtr]::Zero, $tx + 16, $ty + 16, [Math]::Max(640, $tw - 32), [Math]::Max(480, $th - 32), 0x0040) | Out-Null
  Start-Sleep -Milliseconds 180
  if ($isFs) {
    [HklWinMove]::PostMessage($hwnd, 0x0100, [IntPtr]0x7A, [IntPtr]::Zero) | Out-Null
  }
}
`.trim();

function findChromiumBrowserOnWindows(existsSync = fs.existsSync) {
  const pf = process.env.ProgramFiles || 'C:\\Program Files';
  const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const localApp = process.env.LOCALAPPDATA || '';

  const candidates = [
    { name: 'Google Chrome', path: path.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe') },
    { name: 'Google Chrome', path: path.join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe') },
    ...(localApp ? [{ name: 'Google Chrome', path: path.join(localApp, 'Google', 'Chrome', 'Application', 'chrome.exe') }] : []),
    { name: 'Microsoft Edge', path: path.join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe') },
    { name: 'Microsoft Edge', path: path.join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe') },
    { name: 'Brave', path: path.join(pf, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe') },
    ...(localApp ? [{ name: 'Brave', path: path.join(localApp, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe') }] : [])
  ];

  for (const cand of candidates) {
    if (cand.path && existsSync(cand.path)) {
      return { executablePath: cand.path, name: cand.name };
    }
  }
  return null;
}

function findChromiumBrowserOnPosix(platform, existsSync = fs.existsSync) {
  const candidates = platform === 'darwin'
    ? [
        { name: 'Google Chrome', path: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' },
        { name: 'Microsoft Edge', path: '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge' },
        { name: 'Brave', path: '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser' }
      ]
    : [
        { name: 'Google Chrome', path: '/usr/bin/google-chrome' },
        { name: 'Chromium', path: '/usr/bin/chromium' },
        { name: 'Chromium', path: '/usr/bin/chromium-browser' },
        { name: 'Microsoft Edge', path: '/usr/bin/microsoft-edge' },
        { name: 'Brave', path: '/usr/bin/brave-browser' }
      ];
  for (const cand of candidates) {
    if (existsSync(cand.path)) {
      return { executablePath: cand.path, name: cand.name };
    }
  }
  return null;
}

export function resetChromiumWindowPlacement(profileDir) {
  const prefsPath = path.join(profileDir, 'Default', 'Preferences');
  if (!fs.existsSync(prefsPath)) return false;
  try {
    const raw = fs.readFileSync(prefsPath, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && parsed.browser && typeof parsed.browser === 'object') {
      let changed = false;
      if ('window_placement' in parsed.browser) {
        delete parsed.browser.window_placement;
        changed = true;
      }
      if ('window_placement_popup' in parsed.browser) {
        delete parsed.browser.window_placement_popup;
        changed = true;
      }
      if (changed) {
        fs.writeFileSync(prefsPath, JSON.stringify(parsed), 'utf8');
        return true;
      }
    }
  } catch {
    // ignore corrupt/locked preferences file
  }
  return false;
}

export function buildChromiumLaunchArgs({ url, display, mode = 'fullscreen', profileDir }) {
  const isFullscreen = mode !== 'windowed';
  const targetX = isFullscreen ? display.x : display.workX + 24;
  const targetY = isFullscreen ? display.y : display.workY + 24;
  const targetW = isFullscreen ? display.width : Math.max(640, display.workWidth - 48);
  const targetH = isFullscreen ? display.height : Math.max(480, display.workHeight - 48);

  const args = [
    `--user-data-dir=${profileDir}`,
    `--app=${url}`,
    `--window-position=${targetX},${targetY}`,
    `--window-size=${targetW},${targetH}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-session-crashed-bubble',
    '--disable-infobars',
    '--disable-features=Translate',
    '--autoplay-policy=no-user-gesture-required'
  ];

  if (isFullscreen) {
    args.push('--start-fullscreen');
  }

  return args;
}

export function createDisplayManager({
  getPort = () => 3456,
  getConfig = () => ({ screens: { stage: {}, retorno: {} } }),
  profileBaseDir = path.resolve(process.cwd(), 'logs', 'screen-profiles'),
  platform = process.platform,
  probeImpl = null,
  findBrowserImpl = null,
  spawnImpl = spawn,
  execFileImpl = execFileAsync,
  onStateChange = () => {}
} = {}) {
  let cachedDisplays = [];
  let cachedAt = 0;
  const CACHE_TTL_MS = 4000;
  const openWindows = new Map(); // role -> { role, displayId, displayName, displayNumber, mode, pid, url, openedAt, child }

  function detectBrowser() {
    if (typeof findBrowserImpl === 'function') {
      return findBrowserImpl();
    }
    if (platform === 'win32') return findChromiumBrowserOnWindows();
    return findChromiumBrowserOnPosix(platform);
  }

  async function probeOsDisplays() {
    if (typeof probeImpl === 'function') {
      const raw = await probeImpl();
      return normalizeDisplays(raw);
    }

    if (platform === 'win32') {
      try {
        const { stdout } = await execFileImpl(
          'powershell.exe',
          ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', WIN_PROBE_SCRIPT],
          { timeout: 8000, windowsHide: true, maxBuffer: 1024 * 1024 }
        );
        const text = String(stdout || '').trim();
        if (!text) return [];
        const parsed = JSON.parse(text);
        return normalizeDisplays(parsed);
      } catch {
        return [];
      }
    }

    if (platform === 'linux') {
      try {
        const { stdout } = await execFileImpl('xrandr', ['--query'], { timeout: 5000 });
        const lines = String(stdout || '').split(/\r?\n/);
        const found = [];
        for (const line of lines) {
          const m = /^(\S+)\s+connected\s+(primary\s+)?(\d+)x(\d+)\+(-?\d+)\+(-?\d+)/.exec(line);
          if (!m) continue;
          const name = m[1];
          const conn = /hdmi/i.test(name) ? 'HDMI' : (/dp/i.test(name) ? 'DisplayPort' : (/edp|lvds/i.test(name) ? 'Tela Interna' : 'Saída de Vídeo'));
          found.push({
            id: name,
            isPrimary: Boolean(m[2]),
            width: Number(m[3]),
            height: Number(m[4]),
            x: Number(m[5]),
            y: Number(m[6]),
            friendlyName: name,
            connection: conn
          });
        }
        return normalizeDisplays(found);
      } catch {
        return [];
      }
    }

    return [];
  }

  function getOpenWindowsSnapshot() {
    const out = {};
    for (const role of VALID_SCREEN_ROLES) {
      const entry = openWindows.get(role);
      if (entry) {
        out[role] = {
          role: entry.role,
          open: true,
          displayId: entry.displayId,
          displayName: entry.displayName,
          displayNumber: entry.displayNumber,
          mode: entry.mode,
          pid: entry.pid,
          url: entry.url,
          openedAt: entry.openedAt
        };
      } else {
        out[role] = {
          role,
          open: false,
          displayId: '',
          displayName: '',
          displayNumber: 0,
          mode: '',
          pid: null,
          url: '',
          openedAt: 0
        };
      }
    }
    return out;
  }

  async function listDisplays({ refresh = false } = {}) {
    const now = Date.now();
    if (refresh || cachedDisplays.length === 0 || (now - cachedAt) > CACHE_TTL_MS) {
      cachedDisplays = await probeOsDisplays();
      cachedAt = Date.now();
    }
    const browser = detectBrowser();
    return {
      supported: platform === 'win32' || platform === 'linux' || typeof probeImpl === 'function',
      platform,
      browserAvailable: Boolean(browser),
      browserName: browser?.name || '',
      displays: structuredClone(cachedDisplays),
      openWindows: getOpenWindowsSnapshot(),
      detectedAt: cachedAt
    };
  }

  async function closeProfileProcessesOnWindows(profileDir, trackedPid) {
    if (platform !== 'win32' || typeof probeImpl === 'function') {
      return;
    }
    if (trackedPid) {
      try {
        await execFileImpl('taskkill.exe', ['/PID', String(trackedPid), '/T', '/F'], {
          timeout: 4000,
          windowsHide: true
        });
      } catch {
        // process may have already exited
      }
    }
    // Limpa eventual processo órfão usando o mesmo --user-data-dir isolado
    try {
      const safeMarker = path.resolve(profileDir);
      const psCmd = `
        $marker = $env:HKL_PROFILE_DIR
        if (-not $marker) { exit 0 }
        Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
          Where-Object { $_.CommandLine -and $_.CommandLine.IndexOf($marker, [StringComparison]::OrdinalIgnoreCase) -ge 0 } |
          ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
      `.trim();
      await execFileImpl(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psCmd],
        {
          timeout: 4000,
          windowsHide: true,
          env: { ...process.env, HKL_PROFILE_DIR: safeMarker }
        }
      );
    } catch {
      // ignore cleanup failures
    }
  }

  async function closeScreen(role) {
    if (!VALID_SCREEN_ROLES.includes(role)) {
      return { ok: false, error: 'Tela inválida. Use stage ou retorno.' };
    }
    const existing = openWindows.get(role);
    const profileDir = path.join(profileBaseDir, role);

    if (existing) {
      openWindows.delete(role);
      try {
        if (existing.child && typeof existing.child.kill === 'function') {
          existing.child.kill();
        }
      } catch {
        // ignore
      }
    }

    await closeProfileProcessesOnWindows(profileDir, existing?.pid || null);
    onStateChange();
    return { ok: true, role, closed: Boolean(existing), openWindows: getOpenWindowsSnapshot() };
  }

  async function openScreen(role, { displayId, mode } = {}) {
    if (!VALID_SCREEN_ROLES.includes(role)) {
      return { ok: false, error: 'Tela inválida. Use stage ou retorno.' };
    }

    const cfgScreens = getConfig()?.screens || {};
    const saved = cfgScreens[role] || {};
    const targetDisplayId = displayId !== undefined ? String(displayId || '').trim() : String(saved.displayId || '').trim();
    const targetMode = mode === 'windowed' || mode === 'fullscreen'
      ? mode
      : (saved.mode === 'windowed' ? 'windowed' : 'fullscreen');

    const port = getPort();
    const routePath = role === 'retorno' ? '/retorno' : '/stage';
    const url = `http://127.0.0.1:${port}${routePath}`;

    if (!targetDisplayId) {
      return {
        ok: true,
        role,
        launchMode: 'browser-tab',
        url,
        openWindows: getOpenWindowsSnapshot()
      };
    }

    const info = await listDisplays({ refresh: true });
    const display = info.displays.find(d => d.id === targetDisplayId);
    if (!display) {
      return {
        ok: false,
        code: 'DISPLAY_NOT_FOUND',
        role,
        error: 'A fonte de vídeo escolhida não está conectada. Conecte o cabo HDMI/DisplayPort e clique em "Atualizar Fontes".',
        openWindows: getOpenWindowsSnapshot()
      };
    }

    const browser = detectBrowser();
    if (!browser) {
      return {
        ok: false,
        code: 'BROWSER_NOT_FOUND',
        role,
        error: 'Nenhum navegador compatível (Google Chrome ou Microsoft Edge) foi encontrado neste computador.',
        openWindows: getOpenWindowsSnapshot()
      };
    }

    // Fecha janela anterior dessa função para mover/reabrir limpa sem duplicar
    await closeScreen(role);

    const profileDir = path.join(profileBaseDir, role);
    fs.mkdirSync(profileDir, { recursive: true });
    resetChromiumWindowPlacement(profileDir);

    const args = buildChromiumLaunchArgs({ url, display, mode: targetMode, profileDir });
    const child = spawnImpl(browser.executablePath, args, {
      detached: false,
      stdio: 'ignore',
      windowsHide: false
    });

    const entry = {
      role,
      displayId: display.id,
      displayName: display.label,
      displayNumber: display.number,
      mode: targetMode,
      pid: child?.pid || null,
      url,
      openedAt: Date.now(),
      child
    };
    openWindows.set(role, entry);

    if (child && typeof child.on === 'function') {
      child.on('exit', () => {
        if (openWindows.get(role) === entry) {
          openWindows.delete(role);
          onStateChange();
        }
      });
      child.on('error', () => {
        if (openWindows.get(role) === entry) {
          openWindows.delete(role);
          onStateChange();
        }
      });
    }

    // Verificador Win32 em segundo plano para cenários de DPI misto (ex: 150% no notebook + 100% no projetor)
    if (platform === 'win32' && typeof probeImpl !== 'function' && entry.pid) {
      try {
        const helper = spawnImpl(
          'powershell.exe',
          ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-Command', WIN_VERIFY_PLACE_SCRIPT],
          {
            detached: true,
            stdio: 'ignore',
            windowsHide: true,
            env: {
              ...process.env,
              HKL_WIN_PID: String(entry.pid),
              HKL_TARGET_DEV: display.id,
              HKL_TARGET_X: String(display.x),
              HKL_TARGET_Y: String(display.y),
              HKL_TARGET_W: String(display.width),
              HKL_TARGET_H: String(display.height),
              HKL_TARGET_FS: targetMode === 'fullscreen' ? '1' : '0'
            }
          }
        );
        helper?.unref?.();
      } catch {
        // best-effort fallback
      }
    }

    onStateChange();
    return {
      ok: true,
      role,
      launchMode: 'os-window',
      browserName: browser.name,
      window: getOpenWindowsSnapshot()[role],
      openWindows: getOpenWindowsSnapshot()
    };
  }

  async function identifyDisplays() {
    const info = await listDisplays({ refresh: true });
    if (info.displays.length === 0) {
      return { ok: false, error: 'Nenhuma fonte de vídeo foi detectada neste computador.' };
    }

    const cfgScreens = getConfig()?.screens || {};
    const stageId = cfgScreens.stage?.displayId || '';
    const retornoId = cfgScreens.retorno?.displayId || '';

    const payload = info.displays.map((d) => {
      const roles = [];
      if (stageId && stageId === d.id) roles.push('PROJEÇÃO (/stage)');
      if (retornoId && retornoId === d.id) roles.push('RETORNO (/retorno)');
      if (d.isPrimary && roles.length === 0) roles.push('PRINCIPAL');

      let accentHex = 'red';
      if (retornoId && retornoId === d.id && stageId !== d.id) accentHex = 'emerald';
      else if (d.isPrimary && roles.length === 1 && roles[0] === 'PRINCIPAL') accentHex = 'blue';

      return {
        number: d.number,
        title: `${d.shortName}${d.connection && d.connection !== 'Saída de Vídeo' && !d.shortName.includes(d.connection) ? ` (${d.connection})` : ''}`,
        subtitle: `${d.width} × ${d.height} • ${d.refreshHz}Hz${roles.length ? `  |  ${roles.join(' + ')}` : ''}`,
        x: d.x,
        y: d.y,
        width: d.width,
        height: d.height,
        accentHex
      };
    });

    if (platform === 'win32' && typeof probeImpl !== 'function') {
      const proc = spawnImpl(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-Command', WIN_IDENTIFY_SCRIPT],
        {
          detached: true,
          stdio: 'ignore',
          windowsHide: true,
          env: {
            ...process.env,
            HKL_IDENTIFY_JSON: JSON.stringify(payload)
          }
        }
      );
      proc?.unref?.();
    }

    return {
      ok: true,
      identifiedCount: payload.length,
      displays: info.displays
    };
  }

  function stop() {
    for (const entry of openWindows.values()) {
      try {
        if (entry.child && typeof entry.child.kill === 'function') {
          entry.child.kill();
        }
      } catch {
        // ignore
      }
    }
    openWindows.clear();
  }

  return {
    listDisplays,
    openScreen,
    closeScreen,
    identifyDisplays,
    getOpenWindowsSnapshot,
    stop
  };
}
