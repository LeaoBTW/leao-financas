# Funções comuns aos scripts de atualização (projetos de cada pessoa, segredos protegidos pelo Windows).

$PastaDados = Join-Path $env:APPDATA 'LeaoFinancas'
$ArquivoProjetos = Join-Path $PastaDados 'projetos.json'
$ArquivoEstado = Join-Path $PastaDados 'estado-backend.json'

function Passo([string]$texto) {
  Write-Host ''
  Write-Host "==> $texto" -ForegroundColor Cyan
}

# Segredos (token e senha do banco) ficam cifrados com a proteção do Windows (DPAPI):
# só o seu usuário, neste computador, consegue abrir. O arquivo não fica na pasta do projeto.
function Proteger([string]$texto) {
  if (-not $texto) { return '' }
  return (ConvertTo-SecureString $texto -AsPlainText -Force | ConvertFrom-SecureString)
}

function Abrir([string]$cifrado) {
  if (-not $cifrado) { return '' }
  $seguro = ConvertTo-SecureString $cifrado
  $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($seguro)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
}

function LerSegredo([string]$pergunta) {
  $s = Read-Host $pergunta -AsSecureString
  $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
}

function LerProjetos {
  if (-not (Test-Path $ArquivoProjetos)) { return @() }
  $lista = Get-Content $ArquivoProjetos -Raw -Encoding UTF8 | ConvertFrom-Json
  return @($lista)
}

function SalvarProjetos($lista) {
  New-Item -ItemType Directory -Force -Path $PastaDados | Out-Null
  ConvertTo-Json -InputObject @($lista) -Depth 4 | Set-Content -Path $ArquivoProjetos -Encoding UTF8
}

# "Versão" do backend: última migração + conteúdo das funções. Muda quando eu mexo no servidor.
function VersaoBackend([string]$raiz) {
  $ultima = (Get-ChildItem (Join-Path $raiz 'supabase\migrations') -Filter '*.sql' | Sort-Object Name | Select-Object -Last 1).Name
  $arquivos = Get-ChildItem (Join-Path $raiz 'supabase\functions') -Recurse -File | Sort-Object FullName
  $sha = [System.Security.Cryptography.SHA256]::Create()
  $tudo = New-Object System.IO.MemoryStream
  foreach ($a in $arquivos) {
    $bytes = [System.IO.File]::ReadAllBytes($a.FullName)
    $tudo.Write($bytes, 0, $bytes.Length)
  }
  $hash = [BitConverter]::ToString($sha.ComputeHash($tudo.ToArray())).Replace('-', '').Substring(0, 16)
  return "$ultima|$hash"
}
