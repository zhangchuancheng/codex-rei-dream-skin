$ErrorActionPreference = 'Stop'
$skinRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
. (Join-Path $skinRoot 'engine\scripts\common-windows.ps1')
$install = Get-DreamSkinCodexInstall
$node = Get-DreamSkinNodeRuntime
$launchPort = 9335
$manifestPath = Join-Path $PSScriptRoot 'launch-manifest.json'
try {
  $previousManifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
  if ($previousManifest.port -ge 9335 -and $previousManifest.port -le 9345) {
    $launchPort = [int]$previousManifest.port
  }
} catch {}
$manifest = [ordered]@{
  schemaVersion=1; validatedAt=[DateTimeOffset]::Now.ToString('o')
  skinRoot=$skinRoot; nodePath=$node.Path; nodeVersion=$node.Version
  codexExe=$install.Executable; codexPackageRoot=$install.PackageRoot
  codexPackageFullName=$install.PackageFullName; codexPackageFamilyName=$install.PackageFamilyName
  codexVersion=$install.Version; appUserModelId=$install.AppUserModelId
  profilePath=(Join-Path $skinRoot 'cdp-profile'); themeDir=(Join-Path $skinRoot 'active-theme')
  port=$launchPort
}
[IO.File]::WriteAllText((Join-Path $PSScriptRoot 'launch-manifest.json'), ($manifest | ConvertTo-Json), (New-Object Text.UTF8Encoding($false)))
