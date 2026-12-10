# Instala as dependências do app (versões fixadas no package.json, compatíveis com o Expo 57).
# Pode rodar de novo sempre que eu adicionar bibliotecas.
# Uso, na pasta do projeto:
#   powershell -ExecutionPolicy Bypass -File mobile\instalar-dependencias.ps1

$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

function Rodar([string]$descricao, [scriptblock]$comando) {
  Write-Host ''
  Write-Host "==> $descricao" -ForegroundColor Cyan
  & $comando
  if ($LASTEXITCODE -ne 0) { throw "Falhou: $descricao" }
}

Rodar 'Instalando as bibliotecas do package.json' { npm.cmd install }

Rodar 'Instalando gráficos, arquivos, compartilhamento e notificações' {
  npx.cmd expo install react-native-svg expo-file-system expo-sharing expo-notifications
}

Rodar 'Instalando câmera, galeria, compressão de imagem e seletor de PDF (comprovantes)' {
  npx.cmd expo install expo-image-picker expo-image-manipulator expo-document-picker
}

Rodar 'Instalando o gerador de ZIP (baixar comprovantes)' { npm.cmd install fflate@^0.8.3 }

Rodar 'Instalando tarefas em segundo plano (manter o Supabase acordado)' {
  npx.cmd expo install expo-background-task expo-task-manager
}

Rodar 'Instalando atualizações pela nuvem (o app se atualiza sem APK novo)' {
  npx.cmd expo install expo-updates
}

Rodar 'Instalando a vibração ao tocar e o copiar' { npx.cmd expo install expo-haptics expo-clipboard }

Rodar 'Instalando TypeScript' { npm.cmd install --save-dev typescript@~6.0.3 @types/react@~19.2.4 }

# O expo-router puxa animações e gestos. Sem fixar, o npm baixa as versões mais novas (incompatíveis
# com o Expo 57) e o build do APK falha com "package.json and package-lock.json ... not in sync".
Rodar 'Instalando animações e gestos na versão do Expo (o expo-router precisa delas)' {
  npx.cmd expo install react-native-reanimated react-native-worklets react-native-gesture-handler
}

Rodar 'Alinhando versões com o Expo' { npx.cmd expo install --fix }

Write-Host ''
Write-Host 'Dependências instaladas. Para abrir: cd mobile; npx expo start' -ForegroundColor Green
