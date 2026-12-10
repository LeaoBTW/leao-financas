# Publica a versão nova do app para todo mundo (você, sua mãe, seu sogro), sem APK novo.
# 1) Se o servidor mudou, atualiza o servidor de todos antes (o app novo pode precisar dele).
# 2) Manda o código novo para a nuvem da Expo. Cada celular baixa ao abrir o app e usa
#    a partir da abertura seguinte (ou na hora, tocando na faixa "Versão nova" do Início).
# Só chega aos APKs com a mesma versão nativa (impressão digital); o script confere isso antes.

param([string]$Mensagem)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'comum.ps1')
$raiz = Split-Path $PSScriptRoot -Parent

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Host 'Node.js não encontrado. Instale a versão LTS em https://nodejs.org.' -ForegroundColor Red
  exit 1
}

Passo 'Conferindo o servidor de todos'
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'atualizar-backend-todos.ps1') -SoSePrecisar
if ($LASTEXITCODE -ne 0) {
  Write-Host ''
  Write-Host 'Não publiquei o app: o servidor de alguém não atualizou e o app novo poderia dar erro para essa pessoa.' -ForegroundColor Red
  exit 1
}

Set-Location (Join-Path $raiz 'mobile')
Passo 'Conferindo login na Expo'
$ErrorActionPreference = 'Continue'
& npx.cmd --yes eas-cli@latest whoami *> $null
$logado = ($LASTEXITCODE -eq 0)
$ErrorActionPreference = 'Stop'
if (-not $logado) {
  & npx.cmd --yes eas-cli@latest login
  if ($LASTEXITCODE -ne 0) { throw 'Login na Expo falhou.' }
}

# A versão nativa (runtimeVersion) é a "impressão digital" das bibliotecas nativas e da configuração.
# Se nenhum APK foi gerado com a impressão atual, a atualização não chegaria a celular nenhum
# (entrou biblioteca nativa nova, permissão, ícone...): aí é preciso gerar o APK antes.
Passo 'Conferindo se existe APK compatível com este código'
$ErrorActionPreference = 'Continue'
$saidaVersao = & npx.cmd expo-updates runtimeversion:resolve --platform android 2>$null | Out-String
$saidaBuilds = & npx.cmd --yes eas-cli@latest build:list --platform android --status finished --limit 20 --json --non-interactive 2>$null | Out-String
$ErrorActionPreference = 'Stop'
try {
  $versaoAtual = ($saidaVersao.Substring($saidaVersao.IndexOf('{')) | ConvertFrom-Json).runtimeVersion
  $builds = $saidaBuilds.Substring($saidaBuilds.IndexOf('[')) | ConvertFrom-Json
  # A lista de builds traz a versão nativa em "runtime.version" (e a impressão em "fingerprint.hash").
  $versoesApk = @($builds | ForEach-Object { $_.runtime.version; $_.fingerprint.hash; $_.runtimeVersion } | Where-Object { $_ })
} catch {
  $versaoAtual = $null
}
if (-not $versaoAtual -or -not $versoesApk.Count) {
  Write-Host 'Não consegui conferir a versão nativa; publicando mesmo assim.' -ForegroundColor Yellow
} elseif ($versoesApk -notcontains $versaoAtual) {
  Write-Host ''
  Write-Host 'Nenhum APK foi gerado com a versão nativa atual (entrou biblioteca nativa nova ou mudou a configuração do app).' -ForegroundColor Red
  Write-Host 'A atualização não chegaria a nenhum celular. Rode GERAR-APK.bat, instale o APK novo nos três celulares e depois publique.' -ForegroundColor Red
  exit 1
}

# Notas "O que há de novo" (mobile/src/dados/novidades.ts): mostra as desta publicação e avisa se
# não houver nota nova desde a última publicação feita neste computador.
Passo 'Conferindo as notas de novidade'
$arquivoNotas = Join-Path $raiz 'mobile\src\dados\novidades.ts'
$registroNotas = Join-Path $PastaDados 'ultima-novidade-publicada.txt'
$textoNotas = Get-Content $arquivoNotas -Raw -Encoding UTF8
$idNota = [regex]::Match($textoNotas, 'id:\s*"([^"]+)"').Groups[1].Value
$blocoNota = [regex]::Match($textoNotas, 'itens:\s*\[(.*?)\]', 'Singleline').Groups[1].Value
$itensNota = [regex]::Matches($blocoNota, '"((?:[^"\\]|\\.)*)"') | ForEach-Object { $_.Groups[1].Value -replace '\\"', '"' }
$ultimaNota = if (Test-Path $registroNotas) { (Get-Content $registroNotas -Raw).Trim() } else { '' }
if ($idNota -and $idNota -ne $ultimaNota) {
  Write-Host "Notas desta atualização ($idNota):"
  foreach ($i in $itensNota) { Write-Host "  - $i" }
} else {
  Write-Host 'ATENÇÃO: não há nota nova de novidade desde a última publicação.' -ForegroundColor Yellow
  Write-Host 'Se esta atualização muda algo que a pessoa percebe, peça ao Claude a nota em mobile\src\dados\novidades.ts.' -ForegroundColor Yellow
}
$resposta = Read-Host 'Publicar assim? (S/n)'
if ($resposta -and $resposta.Trim().ToLower().StartsWith('n')) {
  Write-Host 'Publicação cancelada.'
  exit 1
}

if (-not $Mensagem) { $Mensagem = "Atualização de $(Get-Date -Format 'dd/MM/yyyy HH:mm')" }
Passo 'Publicando o app novo (1 a 3 minutos)'
& npx.cmd --yes eas-cli@latest update --channel producao --platform android --environment production --message $Mensagem --non-interactive
if ($LASTEXITCODE -ne 0) { throw 'A publicação falhou. Veja a mensagem acima.' }

Write-Host ''
if ($idNota) { New-Item -ItemType Directory -Force -Path $PastaDados | Out-Null; Set-Content -Path $registroNotas -Value $idNota -Encoding UTF8 }
Write-Host 'Publicado para todos.' -ForegroundColor Green
Write-Host 'Cada celular baixa ao abrir o app; a versão nova entra na abertura seguinte (ou na hora, pelo aviso "Atualização do app pronta" no topo da tela).'
Write-Host 'Se algo der errado: DESFAZER-ATUALIZACAO.bat volta todos para a versão anterior.'
