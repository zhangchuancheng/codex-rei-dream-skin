$ErrorActionPreference = 'Stop'
$autoRoot = $PSScriptRoot
$taskName = 'Codex Dream Skin Auto Background'
$userIdentity = [Security.Principal.WindowsIdentity]::GetCurrent()
$userSid = $userIdentity.User.Value
$powershellExe = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$watcher = Join-Path $autoRoot 'auto-background.ps1'
$arguments = '-NoProfile -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File "' + $watcher + '"'
$hostExecutable = Join-Path $autoRoot 'auto-background-host.exe'
if (-not (Test-Path -LiteralPath $hostExecutable)) { throw 'The no-console host must be compiled before startup registration.' }
$scheduler = New-Object -ComObject Schedule.Service
$scheduler.Connect()
$taskFolder = $scheduler.GetFolder('\')
$existing = $null
try { $existing = $taskFolder.GetTask($taskName) } catch {}
if ($null -ne $existing) { throw 'A task with this name already exists; it was not replaced.' }

$definition = $scheduler.NewTask(0)
$definition.RegistrationInfo.Description = 'Apply the saved Codex Dream Skin automatically when the current user opens Codex. Does not open Codex at login.'
$definition.Principal.UserId = $userSid
$definition.Principal.LogonType = 3
$definition.Principal.RunLevel = 0
$definition.Settings.Enabled = $true
$definition.Settings.DisallowStartIfOnBatteries = $false
$definition.Settings.StopIfGoingOnBatteries = $false
$definition.Settings.ExecutionTimeLimit = 'PT0S'
$definition.Settings.MultipleInstances = 2
$definition.Settings.StartWhenAvailable = $true
$definition.Settings.AllowDemandStart = $true
$definition.Settings.RestartInterval = 'PT1M'
$definition.Settings.RestartCount = 3
$trigger = $definition.Triggers.Create(9)
$trigger.UserId = $userSid
$trigger.Enabled = $true
$action = $definition.Actions.Create(0)
$action.Path = $hostExecutable
$action.Arguments = ''
$action.WorkingDirectory = $autoRoot

$startupMode = 'scheduled-task'
$startupPath = $null
try {
  $task = $taskFolder.RegisterTaskDefinition($taskName, $definition, 2, $userSid, $null, 3, $null)
  [IO.File]::WriteAllText((Join-Path $autoRoot 'startup-task.xml'), $task.Xml)
} catch {
  # A user Startup shortcut supports machines that prohibit non-admin task registration.
  $startupMode = 'startup-shortcut'
  $startupPath = Join-Path ([Environment]::GetFolderPath('Startup')) 'Codex Background Auto Loader.lnk'
  if (Test-Path -LiteralPath $startupPath) { throw 'The fallback Startup shortcut already exists; it was not replaced.' }
  $shell = New-Object -ComObject WScript.Shell
  $shortcut = $shell.CreateShortcut($startupPath)
  $shortcut.TargetPath = $hostExecutable
  $shortcut.Arguments = ''
  $shortcut.WorkingDirectory = $autoRoot
  $shortcut.WindowStyle = 7
  $shortcut.Description = 'Automatically load the saved background when Codex is opened.'
  $shortcut.Save()
}

$manifest = [ordered]@{
  installedAt = [DateTimeOffset]::Now.ToString('o')
  mode = $startupMode
  taskName = $taskName
  startupShortcut = $startupPath
  userSid = $userSid
  script = $watcher
  arguments = $arguments
  hostExecutable = $hostExecutable
  initialTheme = 'rei-crimson-ice-v2'
  initialBackgroundSha256 = 'D700C8F6D8C4DF0700A5FB7C88399843F8695FF1A33E9BDEF954F01877BFFDC7'
}
$manifest | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $autoRoot 'installation.json') -Encoding UTF8
[pscustomobject]@{installed=$true;mode=$startupMode;taskName=$taskName;started=$false} | ConvertTo-Json -Compress
