@echo off
echo Encerrando servidor...
taskkill /f /im node.exe >nul 2>&1
echo Servidor encerrado.
timeout /t 2 >nul
exit
