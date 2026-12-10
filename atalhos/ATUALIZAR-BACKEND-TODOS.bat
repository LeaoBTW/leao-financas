@echo off
chcp 65001 >nul
title Atualizar o servidor de todos
cd /d "%~dp0.."
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0..\scripts\atualizar-backend-todos.ps1" %*
echo.
pause
