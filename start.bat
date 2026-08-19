@echo off
cd /d "%~dp0"
title Data Management System
echo ========================================
echo   Data Management System - Starting
echo ========================================
echo.
echo   Backend : http://localhost:3000
echo   Frontend: http://localhost:5173
echo   Login   : admin / admin123
echo.
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0start.ps1"
pause
