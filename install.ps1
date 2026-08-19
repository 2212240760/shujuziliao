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

function Force-RemoveDir {
    param([string]$Target)
    if (-not (Test-Path -LiteralPath $Target)) { return $true }
    try {
        for ($i = 1; $i -le 5; $i++) {
            try {
                Remove-Item -LiteralPath $Target -Recurse -Force -ErrorAction Stop
                if (-not (Test-Path -LiteralPath $Target)) { return $true }
            } catch {
                Start-Sleep -Milliseconds (180 * $i)
            }
        }
        try {
            $safe = (Get-Item -LiteralPath $Target).FullName.TrimEnd('\','/')
            & cmd /c rmdir /s /q `"$safe`" 2>$null | Out-Null
            if (-not (Test-Path -LiteralPath $Target)) { return $true }
        } catch {}
    } catch {}
    return -not (Test-Path -LiteralPath $Target)
}

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  Data Management System - Install" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

$runtime = Resolve-NodeRuntime
if (-not $runtime) {
    Write-Host "[ERROR] Node.js not detected!" -ForegroundColor Red
    Write-Host "  Please install Node.js 16+ from https://nodejs.org/" -ForegroundColor Yellow
    Write-Host "  After installing, close this window and run install.bat again." -ForegroundColor Yellow
    Read-Host "Press Enter to exit"
    exit 1
}
try { $nodeVer = (& $runtime.NodeExe -v).Trim() } catch { $nodeVer = $null }
Write-Host "[OK] Node.js version: $nodeVer" -ForegroundColor Green
try { $npmVer = (& $runtime.NpmCmd -v).Trim() } catch { $npmVer = $null }
Write-Host "[OK] npm version: $npmVer" -ForegroundColor Green
Write-Host ""

$rootNm = Join-Path $root 'node_modules'
$rootLock = Join-Path $root 'package-lock.json'
$clientNm = Join-Path $root 'client\node_modules'
$clientLock = Join-Path $root 'client\package-lock.json'
$stalePackages = @('yargs-parser', 'date-fns', 'bl', 'better-sqlite3', 'prebuild-install', 'node-gyp')
$cleanedAny = $false
foreach ($dir in @($rootNm, $clientNm)) {
    if (-not (Test-Path $dir)) { continue }
    foreach ($name in $stalePackages) {
        $p = Join-Path $dir $name
        if (Test-Path $p) {
            Write-Host "[CLEANUP] Removing stale dir: $p" -ForegroundColor Gray
            $null = Force-RemoveDir -Target $p
            $cleanedAny = $true
        }
    }
}
if (Test-Path $rootLock) {
    Write-Host "[CLEANUP] Removing root package-lock.json to avoid stale entries" -ForegroundColor Gray
    Remove-Item -LiteralPath $rootLock -Force -ErrorAction SilentlyContinue
    $cleanedAny = $true
}
if (Test-Path $clientLock) {
    Write-Host "[CLEANUP] Removing client package-lock.json to avoid stale entries" -ForegroundColor Gray
    Remove-Item -LiteralPath $clientLock -Force -ErrorAction SilentlyContinue
    $cleanedAny = $true
}
if ($cleanedAny) {
    Write-Host ""
}

Write-Host "[0/2] Ensuring clean backend node_modules (retry if EPERM)..." -ForegroundColor Cyan
$null = Force-RemoveDir -Target $rootNm
Write-Host ""

Write-Host "[1/2] Installing backend dependencies (root package.json)..." -ForegroundColor Cyan
& $runtime.NpmCmd install --no-audit --no-fund
if ($LASTEXITCODE -ne 0) {
    Write-Host "[WARN] First backend install attempt failed; retrying once..." -ForegroundColor Yellow
    $null = Force-RemoveDir -Target $rootNm
    Remove-Item -LiteralPath $rootLock -Force -ErrorAction SilentlyContinue
    & $runtime.NpmCmd install --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) {
        Write-Host "[FAIL] Backend dependencies install failed!" -ForegroundColor Red
        Read-Host "Press Enter to exit"
        exit 1
    }
}
Write-Host "[OK] Backend dependencies installed." -ForegroundColor Green
Write-Host ""

Write-Host "[1.5/2] Cleaning frontend stale node_modules..." -ForegroundColor Cyan
$null = Force-RemoveDir -Target $clientNm
Write-Host ""

Write-Host "[2/2] Installing frontend dependencies (client/)..." -ForegroundColor Cyan
Set-Location (Join-Path $root 'client')
& $runtime.NpmCmd install --no-audit --no-fund
if ($LASTEXITCODE -ne 0) {
    Write-Host "[WARN] First frontend install attempt failed; retrying once..." -ForegroundColor Yellow
    Set-Location $root
    $null = Force-RemoveDir -Target $clientNm
    Remove-Item -LiteralPath $clientLock -Force -ErrorAction SilentlyContinue
    Set-Location (Join-Path $root 'client')
    & $runtime.NpmCmd install --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) {
        Set-Location $root
        Write-Host "[FAIL] Frontend dependencies install failed!" -ForegroundColor Red
        Read-Host "Press Enter to exit"
        exit 1
    }
}
Set-Location $root
Write-Host "[OK] Frontend dependencies installed." -ForegroundColor Green
Write-Host ""

Write-Host "========================================" -ForegroundColor Green
Write-Host "  Install completed!" -ForegroundColor Green
Write-Host "  Double-click start.bat to launch." -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Green
Read-Host "Press Enter to exit"
