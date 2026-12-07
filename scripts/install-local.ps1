# Ставит собранное приложение в %LOCALAPPDATA%\Programs\Largo Finance и пересоздаёт ярлык на рабочем столе.
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$src = Join-Path $root "release\win-unpacked"
$dest = Join-Path $env:LOCALAPPDATA "Programs\Largo Finance"
$exe = Join-Path $dest "Largo Finance.exe"
if (-not (Test-Path (Join-Path $src "Largo Finance.exe"))) { throw "Нет сборки: сначала npm run build" }

Get-Process "Largo Finance" -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Milliseconds 800
robocopy $src $dest /MIR /R:3 /W:1 /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -ge 8) { throw "Копирование не удалось (robocopy $LASTEXITCODE)" }

$lnk = Join-Path ([Environment]::GetFolderPath("Desktop")) "Largo Finance.lnk"
if (Test-Path $lnk) { Remove-Item $lnk -Force }
$w = New-Object -ComObject WScript.Shell
$s = $w.CreateShortcut($lnk)
$s.TargetPath = $exe
$s.WorkingDirectory = $dest
$s.IconLocation = "$exe,0"
$s.Description = "Largo Finance"
$s.Save()

Write-Host "Version:  $((Get-Item $exe).VersionInfo.ProductVersion)"
Write-Host "Shortcut: $lnk"
