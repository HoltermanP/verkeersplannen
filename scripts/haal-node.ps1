# Zet Node.js 22 in de map .node van de app (geen beheerdersrechten nodig). Aangeroepen door Start-Windows.bat.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$app = Split-Path $PSScriptRoot
$arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'arm64' } else { 'x64' }
$basis = 'https://nodejs.org/dist/latest-v22.x'
$tmp = Join-Path ([IO.Path]::GetTempPath()) ([Guid]::NewGuid())
New-Item -ItemType Directory $tmp | Out-Null
try {
  Write-Host 'Node.js wordt eenmalig gedownload van nodejs.org...'
  $regel = (Invoke-RestMethod "$basis/SHASUMS256.txt") -split "`n" | Where-Object { $_ -match "win-$arch\.zip$" } | Select-Object -First 1
  $hash, $bestand = $regel.Trim() -split '\s+'
  $zip = Join-Path $tmp $bestand
  Invoke-WebRequest -UseBasicParsing "$basis/$bestand" -OutFile $zip
  if ((Get-FileHash $zip -Algorithm SHA256).Hash -ne $hash) { throw 'Controlegetal van de download klopt niet.' }
  Expand-Archive $zip -DestinationPath $tmp
  $doel = Join-Path $app '.node'
  if (Test-Path $doel) { Remove-Item $doel -Recurse -Force }
  Move-Item (Join-Path $tmp ($bestand -replace '\.zip$', '')) $doel
} finally {
  Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
