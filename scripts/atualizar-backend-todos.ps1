# Atualiza o servidor (tabelas e funções) de TODOS os projetos cadastrados, sem perguntar nada.
# Cadastre os projetos antes com CONFIGURAR-PROJETOS.bat.
#
# -SoSePrecisar: só roda se o servidor mudou desde a última vez que deu certo para todos
# (usado pelo PUBLICAR-ATUALIZACAO.bat antes de mandar o app novo).

param([switch]$SoSePrecisar)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'comum.ps1')
$raiz = Split-Path $PSScriptRoot -Parent
Set-Location $raiz

$projetos = @(LerProjetos)
if (-not $projetos.Count) {
  Write-Host 'Nenhum projeto cadastrado. Rode CONFIGURAR-PROJETOS.bat primeiro.' -ForegroundColor Red
  exit 1
}

$versao = VersaoBackend $raiz
$estado = if (Test-Path $ArquivoEstado) { Get-Content $ArquivoEstado -Raw -Encoding UTF8 | ConvertFrom-Json } else { $null }
$cadastrados = (@($projetos | ForEach-Object { $_.ref }) | Sort-Object) -join ','
if ($SoSePrecisar -and $estado -and $estado.versao -eq $versao -and $estado.projetos -eq $cadastrados) {
  Write-Host 'Servidor de todos já está na versão atual.' -ForegroundColor Green
  exit 0
}

# --yes existe nas versões novas da CLI; nas antigas, confirmamos respondendo "y".
$ErrorActionPreference = 'Continue'
$ajuda = & npx.cmd --yes supabase db push --help 2>&1 | Out-String
$ErrorActionPreference = 'Stop'
$temYes = $ajuda -match '--yes'
# Versões novas da CLI vão mandar o db push para o banco local por padrão; --linked mantém o projeto ligado.
$alvo = if ($ajuda -match '--linked') { @('--linked') } else { @() }

function Rodar([string[]]$argumentos, [string]$erro) {
  & npx.cmd --yes supabase @argumentos
  if ($LASTEXITCODE -ne 0) { throw $erro }
}

$resultado = @()
foreach ($p in $projetos) {
  Passo "$($p.nome) ($($p.ref))"
  try {
    $token = Abrir $p.token
    if ($token) { $env:SUPABASE_ACCESS_TOKEN = $token } else { Remove-Item Env:SUPABASE_ACCESS_TOKEN -ErrorAction SilentlyContinue }
    $env:SUPABASE_DB_PASSWORD = Abrir $p.senha
    Remove-Item -Recurse -Force 'supabase\.temp' -ErrorAction SilentlyContinue

    # A senha vai pela variável SUPABASE_DB_PASSWORD (como argumento, um & ou % nela quebraria o comando).
    Rodar @('link', '--project-ref', $p.ref) 'não consegui ligar ao projeto (token, senha ou projeto pausado?)'
    if ($temYes) {
      Rodar (@('db', 'push', '--yes') + $alvo) 'falha ao aplicar as migrações'
    } else {
      'y' | & npx.cmd --yes supabase db push @alvo
      if ($LASTEXITCODE -ne 0) { throw 'falha ao aplicar as migrações' }
    }
    foreach ($funcao in @('salvar-credenciais', 'validar-conexao', 'sync')) {
      Rodar @('functions', 'deploy', $funcao, '--project-ref', $p.ref, '--no-verify-jwt', '--use-api') "falha ao publicar a função $funcao"
    }
    $resultado += [pscustomobject]@{ Pessoa = $p.nome; Resultado = 'OK' }
  } catch {
    $resultado += [pscustomobject]@{ Pessoa = $p.nome; Resultado = "ERRO: $($_.Exception.Message)" }
  } finally {
    Remove-Item Env:SUPABASE_ACCESS_TOKEN -ErrorAction SilentlyContinue
    Remove-Item Env:SUPABASE_DB_PASSWORD -ErrorAction SilentlyContinue
    Remove-Item -Recurse -Force 'supabase\.temp' -ErrorAction SilentlyContinue
  }
}

Write-Host ''
Write-Host 'Resumo:' -ForegroundColor Cyan
$resultado | Format-Table -AutoSize | Out-String | Write-Host

if ($resultado | Where-Object { $_.Resultado -ne 'OK' }) {
  Write-Host 'Algum servidor não atualizou. Corrija (CONFIGURAR-PROJETOS.bat para trocar senha/token) e rode de novo.' -ForegroundColor Red
  exit 1
}
New-Item -ItemType Directory -Force -Path $PastaDados | Out-Null
[pscustomobject]@{ versao = $versao; projetos = $cadastrados; em = (Get-Date -Format 's') } | ConvertTo-Json | Set-Content -Path $ArquivoEstado -Encoding UTF8
Write-Host 'Servidor de todos atualizado.' -ForegroundColor Green
