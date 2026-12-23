@echo off
cd /d "%~dp0"
set NODE_ENV=production

if exist "%~dp0node.exe" (
    start "" /b "%~dp0node.exe" "%~dp0distserver.cjs"
    timeout /t 2 >nul
    start http://localhost:3000
    exit
)

where node >nul 2>&1
if %errorlevel% equ 0 (
    start "" /b node "%~dp0distserver.cjs"
    timeout /t 2 >nul
    start http://localhost:3000
    exit
)

echo ==========================================================
echo ERRO: node.exe nao foi encontrado na pasta do sistema!
echo Copie o arquivo node.exe para a pasta:
echo %~dp0
echo ==========================================================
pause
