param(
  [string]$Version = (Get-Content (Join-Path $PSScriptRoot '..\package.json') -Raw | ConvertFrom-Json).version
)

$ErrorActionPreference = 'Stop'

$cred = "protocol=https`nhost=github.com`n`n" | git credential fill 2>$null
$token = ($cred | Where-Object { $_ -like 'password=*' } | Select-Object -First 1) -replace '^password=',''
if (-not $token) {
  throw 'Não encontrei credencial do GitHub no git credential helper.'
}

$headers = @{
  Authorization = "Bearer $token"
  'User-Agent'  = 'YouTube-MP3-Release'
  Accept        = 'application/vnd.github+json'
}

$repo = 'eversonfranco-rgb/youtube-mp3'
$tag = "v$Version"
$apiRelease = "https://api.github.com/repos/$repo/releases/tags/$tag"

try {
  $release = Invoke-RestMethod -Method Get -Headers $headers -Uri $apiRelease -TimeoutSec 60
} catch {
  if ($_.Exception.Response.StatusCode.value__ -ne 404) { throw }

  $body = @{
    tag_name         = $tag
    name             = "YouTube MP3 $Version"
    body             = @"
Correções e melhorias desta versão.

- Pré-visualização antes de baixar
- Detecção e salvamento na pasta do Holyrics
- Vídeos em MP4 H.264 + AAC para compatibilidade (Full HD 1080p)
- Atualizações automáticas via GitHub Releases
"@
    draft           = $false
    prerelease      = $false
    generate_release_notes = $true
  } | ConvertTo-Json -Depth 5

  $release = Invoke-RestMethod -Method Post -Headers $headers -Uri "https://api.github.com/repos/$repo/releases" -Body $body -TimeoutSec 60
}

$distDir = Join-Path $PSScriptRoot '..\dist'
$files = Get-ChildItem -Path $distDir -File | Where-Object {
  ($_.Name -like "*-$Version.exe") -or ($_.Name -eq 'latest.yml')
}

if (-not $files) {
  throw "Nenhum arquivo encontrado em dist para a versão $Version. Rode npm run dist primeiro."
}

foreach ($file in $files) {
  $uploadUrl = ($release.upload_url -replace '\{.*\}$', '') + '?name=' + [uri]::EscapeDataString($file.Name)
  $bytes = [System.IO.File]::ReadAllBytes($file.FullName)
  $null = Invoke-RestMethod -Method Post -Uri $uploadUrl -Headers $headers -ContentType 'application/octet-stream' -Body $bytes -TimeoutSec 900
  Write-Host "enviado: $($file.Name) ($([math]::Round($file.Length / 1MB, 1)) MB)"
}

Write-Host "RELEASE: $($release.html_url)"
