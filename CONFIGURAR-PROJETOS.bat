@echo off
chcp 65001 >nul
title Cadastrar os projetos de cada pessoa
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\configurar-projetos.ps1" %*
echo.
pause
