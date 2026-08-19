$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root

function Resolve-NodeRuntime {
    $nodeCmd = Get-Command node -ErrorAction SilentlyContinue
    $npmCmd = Get-Command npm.cmd -ErrorAction SilentlyContinue
    if ($nodeCmd -and $npmCmd) {
        return @{
            NodeExe = $nodeCmd.Source
            NpmCmd = $npmCmd.Source
            Source = 'PATH'
        }
    }

    $candidateDirs = @(
        'C:\Program Files\nodejs',
        'D:\Program Files\nodejs',
        'D:\Program Files (x86)\nodejs',
        (Join-Path $env:LOCALAPPDATA 'Programs\nodejs'),
        (Join-Path $env:LOCALAPPDATA 'nodejs')
    )

    foreach ($dir in $candidateDirs) {
        $nodeExe = Join-Path $dir 'node.exe'
        $npmBat = Join-Path $dir 'npm.cmd'
        if ((Test-Path $nodeExe) -and (Test-Path $npmBat)) {
            return @{
                NodeExe = $nodeExe
                NpmCmd = $npmBat
                Source = $dir
            }
        }
    }

    return $null
}

Write-Host "--- Environment Check ---" -ForegroundColor Cyan
$runtime = Resolve-NodeRuntime
if ($runtime) {
    $n = $null; try { $n = (& $runtime.NodeExe -v).Trim() } catch {}
    $m = $null; try { $m = (& $runtime.NpmCmd -v).Trim() } catch {}
    Write-Host "[OK] Node.js: $n" -ForegroundColor Green
    Write-Host "[OK] npm: $m" -ForegroundColor Green
    Write-Host "[INFO] runtime source: $($runtime.Source)" -ForegroundColor Cyan
} else {
    Write-Host "[MISS] Node.js not installed. Download: https://nodejs.org/" -ForegroundColor Red
    Write-Host "[MISS] npm not found." -ForegroundColor Red
}
Write-Host ""
Write-Host "Project root: $root" -ForegroundColor Gray
$pk = Join-Path $root 'package.json'
$cpk = Join-Path $root 'client\package.json'
$nm = Join-Path $root 'node_modules'
$cnm = Join-Path $root 'client\node_modules'
if (Test-Path $pk) { Write-Host "[OK] root package.json" -ForegroundColor Green } else { Write-Host "[MISS] root package.json" -ForegroundColor Red }
if (Test-Path $cpk) { Write-Host "[OK] client/package.json" -ForegroundColor Green } else { Write-Host "[MISS] client/package.json" -ForegroundColor Red }
if (Test-Path $nm) { Write-Host "[OK] root/node_modules exists (backend deps installed)" -ForegroundColor Green } else { Write-Host "[TODO] Run install.bat first (backend node_modules missing)" -ForegroundColor Yellow }
if (Test-Path $cnm) { Write-Host "[OK] client/node_modules exists (frontend deps installed)" -ForegroundColor Green } else { Write-Host "[TODO] Run install.bat first (frontend node_modules missing)" -ForegroundColor Yellow }
Write-Host ""
Read-Host "Press Enter to exit"
