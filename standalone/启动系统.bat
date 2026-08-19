@echo off
chcp 65001 >nul
echo ========================================
echo   数据资料管理台账系统 - 单机版
echo   无需安装，直接运行
echo ========================================
echo.
echo 正在启动本地服务，请稍候...
echo.

cd /d "%~dp0"

where python >nul 2>nul
if %errorlevel% equ 0 (
    echo 使用 Python 启动服务...
    start "" "http://localhost:8080"
    python -m http.server 8080
    goto :eof
)

where npx >nul 2>nul
if %errorlevel% equ 0 (
    echo 使用 npx serve 启动服务...
    start "" "http://localhost:8080"
    npx serve -l 8080 .
    goto :eof
)

echo.
echo [提示] 未检测到可用的本地服务器程序。
echo 你可以直接双击 index.html 在浏览器中打开使用，
echo 但部分功能（如文件下载）可能受限。
echo 建议安装 Python 或 Node.js 获得完整体验。
echo.
pause
start "" "index.html"
