$ErrorActionPreference = 'Stop'
$autoRoot = $PSScriptRoot
$manifest = Get-Content -LiteralPath (Join-Path $autoRoot 'installation.json') -Raw | ConvertFrom-Json
[IO.File]::WriteAllText((Join-Path $autoRoot 'disabled'), [DateTimeOffset]::Now.ToString('o'))
if ($manifest.mode -eq 'scheduled-task') {
  $scheduler = New-Object -ComObject Schedule.Service
  $scheduler.Connect()
  $task = $scheduler.GetFolder('\').GetTask($manifest.taskName)
  $task.Enabled = $false
} elseif ($manifest.mode -eq 'startup-shortcut') {
  $expected = Join-Path ([Environment]::GetFolderPath('Startup')) 'Codex Background Auto Loader.lnk'
  if ($manifest.startupShortcut -cne $expected) { throw 'Unexpected Startup shortcut path; no shortcut was removed.' }
  Remove-Item -LiteralPath $expected -Force -ErrorAction SilentlyContinue
}
Write-Output 'Automatic background loading is disabled. The current Codex window and saved theme are unchanged.'
