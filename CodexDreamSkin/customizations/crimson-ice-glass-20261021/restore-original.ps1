[CmdletBinding()]
param([int]$Port = 9335)

$ErrorActionPreference = 'Stop'
$dsRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$dsOriginal = Join-Path $PSScriptRoot 'backup\active-theme'
$dsActive = Join-Path $dsRoot 'active-theme'
$dsNode = Join-Path $dsRoot 'engine\runtime\node\node.exe'
$dsInjector = Join-Path $dsRoot 'engine\scripts\injector.mjs'

# Restore only theme settings; the original wallpaper has not been changed.
$dsExpectedArt = 'D700C8F6D8C4DF0700A5FB7C88399843F8695FF1A33E9BDEF954F01877BFFDC7'
if ((Get-FileHash -Algorithm SHA256 -LiteralPath (Join-Path $dsActive 'background.png')).Hash -ne $dsExpectedArt) {
  throw 'The active wallpaper has changed since this backup. Restoration stopped without modifying files.'
}
& $dsNode $dsInjector --check-payload --theme-dir $dsOriginal
if ($LASTEXITCODE -ne 0) { throw 'The original theme did not pass validation.' }

. (Join-Path $dsRoot 'engine\scripts\common-windows.ps1')
$dsVerified = Get-DreamSkinVerifiedCdpIdentityForAnyRegistered -Port $Port
Copy-Item -LiteralPath (Join-Path $dsOriginal 'theme.json') -Destination (Join-Path $dsActive 'theme.json') -Force
Copy-Item -LiteralPath (Join-Path $dsOriginal 'theme.css') -Destination (Join-Path $dsActive 'theme.css') -Force
if ($null -eq $dsVerified) {
  Write-Output 'Original theme restored on disk. It will apply on the next Dream Skin launch; no application was restarted.'
  return
}
& $dsNode $dsInjector --once --port $Port --browser-id $dsVerified.Identity.BrowserId --theme-dir $dsActive --timeout-ms 10000
if ($LASTEXITCODE -ne 0) { throw 'Original theme restored on disk, but live application failed. See the injector output above.' }
Write-Output 'Original wallpaper theme restored and applied. The new glass theme remains saved in the theme library.'
