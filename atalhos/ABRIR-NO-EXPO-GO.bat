@echo off
chcp 65001 >nul
title App em modo de desenvolvimento (Expo Go)
cd /d "%~dp0..\mobile"
echo Escaneie o QR code com o app Expo Go no celular. Para parar, feche esta janela.
echo.
rem --clear: sem o cache antigo do Metro (depois de trocar bibliotecas ele causava erros como o do Worklets).
call npx.cmd expo start --tunnel --clear
pause
