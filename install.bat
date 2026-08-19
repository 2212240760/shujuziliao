@echo off
cd /d "%~dp0"
echo ========================================
echo   Data Management System - Install
echo ========================================
echo.
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1"
