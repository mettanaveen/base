# Base Desk installer for Windows.
# Finds the vault you opened last in Obsidian and puts the plugin in .obsidian\plugins.
# Your notes and settings are not touched.
& {
  $ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  $list = "$env:APPDATA\obsidian\obsidian.json"
  if (-not (Test-Path $list)) { Write-Host 'Open Obsidian and make a vault first, then run this again.'; return }
  $all = (Get-Content $list -Raw -Encoding UTF8 | ConvertFrom-Json).vaults.PSObject.Properties.Value
  $v = $all | Where-Object { Test-Path -LiteralPath $_.path } | Sort-Object ts -Descending | Select-Object -First 1
  if (-not $v) { Write-Host 'No vault found. Make one in Obsidian, then run this again.'; return }
  $to = Join-Path $v.path '.obsidian\plugins'; $zip = Join-Path $env:TEMP 'base-desk.zip'
  New-Item -ItemType Directory -Force -Path $to | Out-Null
  Write-Host 'Downloading Base Desk (8 MB)...'
  Invoke-WebRequest 'https://github.com/mettanaveen/base/raw/main/download/base-desk.zip' -OutFile $zip -UseBasicParsing
  Expand-Archive -LiteralPath $zip -DestinationPath $to -Force
  Remove-Item $zip
  Write-Host "Done. Base Desk is in: $($v.path)"
  Write-Host 'Now close Obsidian, open it, and turn on Base Desk in Settings, Community plugins.'
}
