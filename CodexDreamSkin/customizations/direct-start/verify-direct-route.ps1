$ErrorActionPreference = 'Stop'
$directRoot=$PSScriptRoot
$skinRoot=[IO.Path]::GetFullPath((Join-Path $directRoot '..\..'))
. (Join-Path $skinRoot 'engine\scripts\common-windows.ps1')
. (Join-Path $skinRoot 'customizations\auto-background\native-process.ps1')
$request=Get-Content -LiteralPath (Join-Path $directRoot 'route-request.json') -Raw | ConvertFrom-Json
if($request.route -notin @('file-quit','tray-exit')){throw 'Invalid route'}
$report=[ordered]@{route=$request.route;pass=$false;phase='waiting-for-native-quit';startedAt=[DateTimeOffset]::Now.ToString('o')}
$reportPath=Join-Path $directRoot ($request.route+'-result.json')
function Save-Report { $report | ConvertTo-Json -Depth 12 | Set-Content -LiteralPath $reportPath -Encoding UTF8 }
$install=Get-DreamSkinCodexInstall
function Get-Mains { return @(Get-DreamSkinCodexProcesses -Codex $install | Where-Object {$_.CommandLine -notmatch '(?:^|\s)--type='}) }
try {
  Save-Report
  $deadline=(Get-Date).AddMinutes(4)
  do {
    $old=Get-Process -Id ([int]$request.mainPid) -ErrorAction SilentlyContinue
    if(-not $old -or (Get-DreamSkinProcessStartedAt -ProcessId ([int]$request.mainPid)) -cne $request.mainStartedAt){$old=$null;break}
    Start-Sleep -Milliseconds 300
  } while((Get-Date) -lt $deadline)
  if($old){throw 'Native Quit was not completed'}
  Start-Sleep -Seconds 1
  $report.allMainProcessesGone=(Get-Mains).Count -eq 0
  $report.oldCdpGone=@(Get-DreamSkinPortListeners -Port ([int]$request.port)).Count -eq 0
  if(-not $report.allMainProcessesGone -or -not $report.oldCdpGone){throw 'App did not fully exit'}
  $report.exitObservedAt=[DateTimeOffset]::Now.ToString('o')
  $report.phase='launching-direct-entry';$report.launchEntry=$request.launchEntry;Save-Report
  $timer=[Diagnostics.Stopwatch]::StartNew()
  $null=Start-Process -FilePath $request.launchEntry -WindowStyle Hidden -PassThru
  $seenMains=New-Object 'System.Collections.Generic.HashSet[int]'
  $deadline=(Get-Date).AddSeconds(35)
  $launch=$null
  do {
    foreach($item in @(Get-Mains)){[void]$seenMains.Add([int]$item.ProcessId)}
    try {
      $candidate=Get-Content -LiteralPath (Join-Path $directRoot 'last-launch.json') -Raw | ConvertFrom-Json
      if($candidate.launchId -cne $request.beforeLaunchId -and $candidate.phase -in @('ready','failed')){$launch=$candidate;break}
    } catch {}
    Start-Sleep -Milliseconds 150
  } while((Get-Date) -lt $deadline)
  $report.readyMilliseconds=$timer.ElapsedMilliseconds
  if(-not $launch -or $launch.phase -ne 'ready'){throw "Direct launch failed: $($launch.error)"}
  $report.launch=$launch
  $mainPid=[int]$launch.mainPid
  $mainStarted=Get-DreamSkinProcessStartedAt -ProcessId $mainPid
  $deadline=(Get-Date).AddSeconds(8)
  do {
    foreach($item in @(Get-Mains)){[void]$seenMains.Add([int]$item.ProcessId)}
    if((Get-DreamSkinProcessStartedAt -ProcessId $mainPid) -cne $mainStarted){throw 'Main process exited or restarted after direct launch'}
    Start-Sleep -Milliseconds 250
  } while((Get-Date) -lt $deadline)
  $report.observedMainPids=@($seenMains)
  $report.singleLaunchNoRestart=$seenMains.Count -eq 1 -and $seenMains.Contains($mainPid) -and $launch.appLaunches -eq 1 -and $launch.automaticRestarts -eq 0
  $report.visibleMain=(Get-Process -Id $mainPid).MainWindowHandle -ne [IntPtr]::Zero
  $state=Read-DreamSkinState -Path (Join-Path $skinRoot 'state.json')
  $report.newBrowserSession=$state.browserId -cne $request.browserId
  $report.themeMilliseconds=$launch.themeMilliseconds
  $trace=$launch.early.startupTrace
  $report.firstSurfaceAlreadySkinned=$null -ne $trace -and $trace.visibleAppSurfaceFrames -gt 0 -and $null -ne $trace.firstSurfaceAt -and $null -ne $trace.firstSkinAt -and $null -ne $trace.firstArtReadyAt -and $trace.visibleUnskinnedSurfaceFrames -eq 0 -and $trace.visibleWallpaperNotReadySurfaceFrames -eq 0 -and $null -ne $trace.firstContentfulPaintAt -and $trace.scriptAt -le $trace.firstContentfulPaintAt
  $verify=Join-Path $skinRoot 'engine\scripts\verify-dream-skin.ps1'
  $screenshot=Join-Path $directRoot ($request.route+'-restored.png')
  $arguments='-NoProfile -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File "'+$verify+'" -ScreenshotPath "'+$screenshot+'"'
  $code=Invoke-AutoBackgroundProcess -FilePath (Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe') -Arguments $arguments -OutputPath (Join-Path $directRoot ($request.route+'-verify.json')) -ErrorPath (Join-Path $directRoot ($request.route+'-error.log'))
  $report.rendererVerified=$code -eq 0
  $report.screenshot=$screenshot
  $report.pass=$report.singleLaunchNoRestart -and $report.visibleMain -and $report.newBrowserSession -and $report.rendererVerified -and $report.firstSurfaceAlreadySkinned -and $report.themeMilliseconds -lt 20000
  $report.phase=if($report.pass){'passed'}else{'failed'}
  $report.completedAt=[DateTimeOffset]::Now.ToString('o');Save-Report
  if(-not $report.pass){exit 1}
} catch {$report.phase='failed';$report.error=$_.Exception.Message;Save-Report;exit 1}
