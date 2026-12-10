# Gera o APK do app na nuvem da Expo e baixa para a pasta "apk" do projeto.
# Não precisa mexer em nada: o número da versão sobe sozinho a cada APK.
# Jeito fácil: dar dois cliques em GERAR-APK.bat, na pasta principal do projeto.
#
# Na primeira vez:
#  - entre com a sua conta da Expo (expo.dev) quando pedir;
#  - responda Y para criar o projeto na Expo e para gerar a chave Android.

$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

function Passo([string]$texto) {
  Write-Host ''
  Write-Host "==> $texto" -ForegroundColor Cyan
}

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Host 'Node.js não encontrado. Instale a versão LTS em https://nodejs.org e tente de novo.' -ForegroundColor Red
  exit 1
}

if (-not (Test-Path (Join-Path $PSScriptRoot 'node_modules'))) {
  Passo 'Primeira vez neste computador: instalando as bibliotecas do app'
  & powershell -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'instalar-dependencias.ps1')
  if ($LASTEXITCODE -ne 0) { throw 'Falha ao instalar as bibliotecas.' }
}

# Confere aqui, antes de entrar na fila da Expo (que pode levar horas), se as bibliotecas estão
# nas versões do Expo 57. Versão errada faz o build falhar só depois da fila.
Passo 'Conferindo as versões das bibliotecas'
$ErrorActionPreference = 'Continue'
$env:CI = '1'
& npx.cmd expo install --check
$versoesOk = ($LASTEXITCODE -eq 0)
Remove-Item Env:CI -ErrorAction SilentlyContinue
$ErrorActionPreference = 'Stop'
if (-not $versoesOk) {
  Write-Host ''
  Write-Host 'Há bibliotecas fora da versão do Expo (lista acima). Rode INSTALAR-DEPENDENCIAS.bat e depois gere o APK de novo.' -ForegroundColor Red
  exit 1
}

Passo 'Conferindo login na Expo'
$ErrorActionPreference = 'Continue'
& npx.cmd --yes eas-cli@latest whoami *> $null
$logado = ($LASTEXITCODE -eq 0)
$ErrorActionPreference = 'Stop'
if (-not $logado) {
  Write-Host 'Entre com o e-mail (ou usuário) e a senha da sua conta Expo.'
  & npx.cmd --yes eas-cli@latest login
  if ($LASTEXITCODE -ne 0) { throw 'Login na Expo falhou.' }
}

Passo 'Gerando o APK na nuvem da Expo (10 a 30 minutos; pode deixar rodando)'
& npx.cmd --yes eas-cli@latest build --platform android --profile apk --wait
if ($LASTEXITCODE -ne 0) { throw 'O build falhou. Veja o link do build acima para o detalhe do erro.' }

Passo 'Baixando o APK'
$pasta = Join-Path (Split-Path $PSScriptRoot -Parent) 'apk'
New-Item -ItemType Directory -Force -Path $pasta | Out-Null
try {
  $ErrorActionPreference = 'Continue'
  $saida = & npx.cmd --yes eas-cli@latest build:list --platform android --status finished --limit 1 --json --non-interactive 2>$null | Out-String
  $ErrorActionPreference = 'Stop'
  $inicio = $saida.IndexOf('[')
  $builds = $saida.Substring($inicio) | ConvertFrom-Json
  $url = $builds[0].artifacts.buildUrl
  if (-not $url) { $url = $builds[0].artifacts.applicationArchiveUrl }
  if (-not $url) { throw 'link não encontrado' }
  $data = Get-Date -Format 'yyyy-MM-dd_HHmm'
  $arquivo = Join-Path $pasta "LeaoFinancas_$data.apk"
  Invoke-WebRequest -Uri $url -OutFile $arquivo -UseBasicParsing
  Copy-Item $arquivo (Join-Path $pasta 'LeaoFinancas.apk') -Force
  Write-Host ''
  Write-Host "APK pronto: $arquivo" -ForegroundColor Green
  Write-Host 'Mande o arquivo LeaoFinancas.apk para o celular (WhatsApp, Drive, cabo USB) e toque nele para instalar.'
  Start-Process explorer.exe $pasta
} catch {
  $ErrorActionPreference = 'Stop'
  Write-Host ''
  Write-Host 'O APK foi gerado, mas não consegui baixar sozinho.' -ForegroundColor Yellow
  Write-Host 'Abra o link do build mostrado acima (ou expo.dev > seu projeto > Builds) e baixe o APK por lá.'
}
