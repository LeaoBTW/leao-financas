# Volta todos os celulares para a versão anterior do app (se uma atualização der problema).
# A CLI da Expo mostra as últimas publicações para escolher. Também dá para fazer em
# expo.dev > seu projeto > Updates > (escolha a anterior) > Republish.

$ErrorActionPreference = 'Stop'
Set-Location (Join-Path (Split-Path $PSScriptRoot -Parent) 'mobile')
& npx.cmd --yes eas-cli@latest update:rollback
if ($LASTEXITCODE -ne 0) {
  Write-Host ''
  Write-Host 'Não consegui pelo terminal. Abra expo.dev > seu projeto > Updates, escolha a publicação anterior e clique em Republish.' -ForegroundColor Yellow
  exit 1
}
Write-Host 'Pronto: os celulares voltam para a versão escolhida na próxima vez que abrirem o app.' -ForegroundColor Green
