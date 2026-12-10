@echo off
chcp 65001 >nul
title Publicar o app novo para todos
cd /d "%~dp0.."
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0..\scripts\publicar-atualizacao.ps1" %*
echo.
pause
