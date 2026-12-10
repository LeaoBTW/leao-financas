# Cadastra uma vez o projeto Supabase de cada pessoa que usa o app (você, sua mãe, seu sogro...).
# Depois disso, ATUALIZAR-BACKEND-TODOS.bat e PUBLICAR-ATUALIZACAO.bat rodam sem perguntar nada.
#
# Para cada pessoa:
#  - Project ID (Supabase > Project Settings > General);
#  - senha do banco de dados (a criada junto com o projeto);
#  - token de acesso da conta Supabase DELA (supabase.com/dashboard/account/tokens > Generate new token).
#    Para o seu próprio projeto, deixe o token vazio: usa o login que já está neste computador.

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'comum.ps1')

function Mostrar($lista) {
  Write-Host ''
  if (-not $lista.Count) { Write-Host 'Nenhum projeto cadastrado ainda.' -ForegroundColor Yellow; return }
  Write-Host 'Projetos cadastrados:' -ForegroundColor Cyan
  for ($i = 0; $i -lt $lista.Count; $i++) {
    $p = $lista[$i]
    $conta = if ($p.token) { 'conta dela (token)' } else { 'sua conta' }
    Write-Host ("  {0}) {1} - {2} - {3}" -f ($i + 1), $p.nome, $p.ref, $conta)
  }
}

$lista = [System.Collections.ArrayList]@(LerProjetos)
while ($true) {
  Mostrar $lista
  Write-Host ''
  $op = (Read-Host '[A]dicionar, [T]rocar senha/token, [R]emover ou [S]air').Trim().ToUpper()
  if ($op -eq 'S' -or $op -eq '') { break }

  if ($op -eq 'A') {
    $nome = (Read-Host 'Nome (ex.: Mãe)').Trim()
    $ref = (Read-Host 'Project ID (20 letras e números)').Trim()
    if ($ref -notmatch '^[a-z0-9]{20}$') { Write-Host 'Project ID inválido.' -ForegroundColor Red; continue }
    if ($lista | Where-Object { $_.ref -eq $ref }) { Write-Host 'Esse projeto já está cadastrado.' -ForegroundColor Red; continue }
    $token = LerSegredo 'Token de acesso da conta Supabase dela (vazio = sua conta)'
    $senha = LerSegredo 'Senha do banco de dados desse projeto'
    if (-not $senha) { Write-Host 'A senha do banco é obrigatória.' -ForegroundColor Red; continue }
    [void]$lista.Add([pscustomobject]@{ nome = $nome; ref = $ref; token = (Proteger $token); senha = (Proteger $senha) })
    SalvarProjetos $lista
    Write-Host "Salvo: $nome." -ForegroundColor Green
  }
  elseif ($op -eq 'T') {
    $n = (Read-Host 'Número do projeto') -as [int]
    if (-not $n -or $n -lt 1 -or $n -gt $lista.Count) { continue }
    $p = $lista[$n - 1]
    $token = LerSegredo 'Novo token (vazio = mantém o atual; digite - para usar a sua conta)'
    if ($token -eq '-') { $p.token = '' } elseif ($token) { $p.token = Proteger $token }
    $senha = LerSegredo 'Nova senha do banco (vazio = mantém a atual)'
    if ($senha) { $p.senha = Proteger $senha }
    SalvarProjetos $lista
    Write-Host 'Atualizado.' -ForegroundColor Green
  }
  elseif ($op -eq 'R') {
    $n = (Read-Host 'Número do projeto para remover') -as [int]
    if ($n -and $n -ge 1 -and $n -le $lista.Count) {
      $lista.RemoveAt($n - 1)
      SalvarProjetos $lista
      Write-Host 'Removido.' -ForegroundColor Green
    }
  }
}
Write-Host ''
Write-Host "Os dados ficam em $ArquivoProjetos (senhas e tokens cifrados pelo Windows, só abrem no seu usuário)."
