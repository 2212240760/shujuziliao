$ErrorActionPreference = 'Continue'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root

function Resolve-NodeRuntime {
    $nodeCmd = Get-Command node -ErrorAction SilentlyContinue
    $npmCmd = Get-Command npm.cmd -ErrorAction SilentlyContinue
    if ($nodeCmd -and $npmCmd) {
        return @{
            NodeExe = $nodeCmd.Source
            NpmCmd = $npmCmd.Source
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
            if ($env:Path -notlike "*$dir*") {
                $env:Path = "$dir;$env:Path"
            }
            return @{
                NodeExe = $nodeExe
                NpmCmd = $npmBat
            }
        }
    }

    return $null
}

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  Data Management System - Starting" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "  Backend API   : http://localhost:3000" -ForegroundColor White
Write-Host "  Frontend UI   : http://localhost:5173" -ForegroundColor White
Write-Host "  Default login : admin / admin123" -ForegroundColor White
Write-Host ""

$runtime = Resolve-NodeRuntime
if (-not $runtime) {
    Write-Host "[ERROR] Node.js / npm not found." -ForegroundColor Red
    Write-Host "  Please install Node.js 16+ first: https://nodejs.org/" -ForegroundColor Yellow
    Write-Host "  Then rerun install.bat, and after that run start.bat." -ForegroundColor Yellow
    Read-Host "Press Enter to exit"
    exit 1
}

$rootNodeModules = Join-Path $root 'node_modules'
$clientNodeModules = Join-Path $root 'client\node_modules'
if (-not (Test-Path $rootNodeModules) -or -not (Test-Path $clientNodeModules)) {
    Write-Host "[ERROR] Dependencies are not installed yet." -ForegroundColor Red
    Write-Host "  Please run install.bat first, then run start.bat again." -ForegroundColor Yellow
    Read-Host "Press Enter to exit"
    exit 1
}

Write-Host "Opening browser..." -ForegroundColor Gray
try { Start-Process "http://localhost:5173" } catch {}
Write-Host ""

& $runtime.NpmCmd run dev
