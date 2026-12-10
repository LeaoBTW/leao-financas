@echo off
chcp 65001 >nul
title Voltar o app para a versao anterior
cd /d "%~dp0.."
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0..\scripts\desfazer-atualizacao.ps1" %*
echo.
pause
