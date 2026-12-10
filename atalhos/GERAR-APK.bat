@echo off
chcp 65001 >nul
title Gerar o APK do app
cd /d "%~dp0.."
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0..\mobile\gerar-apk.ps1"
echo.
pause
