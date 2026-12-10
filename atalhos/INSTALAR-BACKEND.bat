@echo off
chcp 65001 >nul
title Instalar ou atualizar o servidor (Supabase)
cd /d "%~dp0.."
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0..\scripts\instalar.ps1"
echo.
pause
