@echo off
chcp 65001 >nul
title Instalar as bibliotecas do app
cd /d "%~dp0.."
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0..\mobile\instalar-dependencias.ps1"
echo.
pause
