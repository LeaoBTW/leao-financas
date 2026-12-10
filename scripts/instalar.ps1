# Instala ou atualiza o backend (tabelas + funções) num projeto Supabase.
#
# Jeito fácil: dar dois cliques em INSTALAR-BACKEND.bat, na pasta principal do projeto.
# Ou, no PowerShell, na pasta do projeto:
#   powershell -ExecutionPolicy Bypass -File scripts\instalar.ps1 -ProjectRef SEU_PROJECT_REF
#
# Para o projeto de outra pessoa, acrescente -Sair: no fim ele desconecta a conta
# Supabase dela deste computador.

param(
  [string]$ProjectRef,
  [switch]$Sair
)

$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')

function Passo([string]$texto) {
  Write-Host ''
  Write-Host "==> $texto" -ForegroundColor Cyan
}

function Supabase([string[]]$argumentos, [string]$erro) {
  & npx.cmd --yes supabase @argumentos
  if ($LASTEXITCODE -ne 0) { throw $erro }
}

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Host 'Node.js não encontrado. Instale a versão LTS em https://nodejs.org e abra um terminal novo.' -ForegroundColor Red
  exit 1
}

if (-not $ProjectRef) {
  Write-Host 'Project ID do Supabase (Project Settings > General > Project ID):' -ForegroundColor Cyan
  $ProjectRef = (Read-Host 'Project ID').Trim()
  $resp = Read-Host 'Este projeto é de OUTRA pessoa? Se sim, a conta Supabase dela é desconectada deste computador no fim (s/n)'
  if ($resp -match '^[sSyY]') { $Sair = $true }
}

if ($ProjectRef -notmatch '^[a-z0-9]{20}$') {
  Write-Host 'O ProjectRef tem 20 letras minúsculas e números (Supabase > Project Settings > General > Project ID).' -ForegroundColor Red
  exit 1
}

if ($Sair) {
  # Projeto de outra pessoa: desconecta qualquer conta antes, para o navegador pedir o login DELA.
  $ErrorActionPreference = 'Continue'
  & npx.cmd --yes supabase logout --yes *> $null
  $ErrorActionPreference = 'Stop'
  Remove-Item -Recurse -Force 'supabase\.temp' -ErrorAction SilentlyContinue
}

Passo 'Conferindo login na CLI do Supabase'
$ErrorActionPreference = 'Continue'
& npx.cmd --yes supabase projects list *> $null
$logado = ($LASTEXITCODE -eq 0)
$ErrorActionPreference = 'Stop'
if (-not $logado) {
  Write-Host 'Vai abrir o navegador para você entrar na sua conta Supabase.'
  Supabase @('login') 'Login no Supabase falhou.'
}

Passo "Ligando esta pasta ao projeto $ProjectRef (vai pedir a senha do banco)"
Supabase @('link', '--project-ref', $ProjectRef) 'Não foi possível ligar ao projeto.'

Passo 'Criando ou atualizando as tabelas (responda Y para confirmar)'
Supabase @('db', 'push') 'Falha ao aplicar as migrações.'

foreach ($funcao in @('salvar-credenciais', 'validar-conexao', 'sync')) {
  Passo "Publicando a função $funcao"
  Supabase @('functions', 'deploy', $funcao, '--project-ref', $ProjectRef, '--no-verify-jwt', '--use-api') "Falha ao publicar $funcao."
}

if ($Sair) {
  Passo 'Saindo da conta Supabase neste computador'
  & npx.cmd --yes supabase logout --yes
  Remove-Item -Recurse -Force 'supabase\.temp' -ErrorAction SilentlyContinue
}

Write-Host ''
Write-Host 'Backend instalado.' -ForegroundColor Green
