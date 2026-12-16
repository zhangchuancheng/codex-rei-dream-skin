$ErrorActionPreference = 'Stop'
$autoRoot = $PSScriptRoot
$skinRoot = [IO.Path]::GetFullPath((Join-Path $autoRoot '..\..'))
. (Join-Path $skinRoot 'engine\scripts\common-windows.ps1')
. (Join-Path $autoRoot 'native-process.ps1')
$request = Get-Content -LiteralPath (Join-Path $autoRoot 'route-request.json') -Raw | ConvertFrom-Json
if ($request.route -notin @('file-quit','tray-exit')) { throw 'Invalid verification route' }
if (-not $request.browserId -or -not $request.mainStartedAt -or -not $request.watcherStartedAt) { throw 'Missing baseline process identities' }
$reportPath = Join-Path $autoRoot ($request.route + '-result.json')
$report = [ordered]@{ route=$request.route; pass=$false; phase='waiting-for-native-quit'; startedAt=[DateTimeOffset]::Now.ToString('o') }
function Save-Report { $report | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $reportPath -Encoding UTF8 }
function Get-Mains {
  return @(Get-DreamSkinCodexProcesses -Codex $install | Where-Object { $_.CommandLine -notmatch '(?:^|\s)--type=' })
}
try {
  $install = Get-DreamSkinCodexInstall
  Save-Report
  $deadline = (Get-Date).AddMinutes(3)
  do {
    $old = Get-Process -Id ([int]$request.mainPid) -ErrorAction SilentlyContinue
    if (-not $old -or (Get-DreamSkinProcessStartedAt -ProcessId ([int]$request.mainPid)) -cne $request.mainStartedAt) { $old=$null; break }
    Start-Sleep -Milliseconds 400
  } while ((Get-Date) -lt $deadline)
  if ($old) { throw 'The requested native Quit did not finish within three minutes.' }
  Start-Sleep -Seconds 4
  $report.allMainProcessesGone = (Get-Mains).Count -eq 0
  $report.cdpListenerGone = @(Get-DreamSkinPortListeners -Port ([int]$request.port)).Count -eq 0
  $report.watcherSurvivedQuit = (Get-DreamSkinProcessStartedAt -ProcessId ([int]$request.watcherPid)) -ceq $request.watcherStartedAt
  $report.exitObservedAt = [DateTimeOffset]::Now.ToString('o')
  if (-not $report.allMainProcessesGone -or -not $report.cdpListenerGone -or -not $report.watcherSurvivedQuit) {
    throw 'Native quit did not leave the application closed and the background watcher alive.'
  }
  $report.phase = 'opening-normal-registered-app'
  Save-Report
  $report.ordinaryLaunchPid = Start-DreamSkinCodex -Codex $install
  $deadline = (Get-Date).AddMinutes(3)
  do {
    Start-Sleep -Seconds 2
    $mains = @(Get-Mains)
    $current = Read-DreamSkinState -Path (Join-Path $skinRoot 'state.json')
    try {
      $status = Get-Content -LiteralPath (Join-Path $autoRoot 'status.json') -Raw | ConvertFrom-Json
      if ($null -eq $status) { continue }
    } catch { continue }
    if ($mains.Count -eq 1 -and $status.status -eq 'healthy' -and $current.browserId -cne $request.browserId) { break }
  } while ((Get-Date) -lt $deadline)
  if ($mains.Count -ne 1 -or $status.status -ne 'healthy') { throw "Automatic restoration failed: $($status.status) $($status.detail)" }
  $listeners = @(Get-DreamSkinPortListeners -Port ([int]$current.port))
  $report.singleMainOwnsCdp = $listeners.Count -gt 0 -and @($listeners | Where-Object { $_.OwningProcess -ne $mains[0].ProcessId }).Count -eq 0
  $report.visibleMain = (Get-Process -Id $mains[0].ProcessId).MainWindowHandle -ne [IntPtr]::Zero
  $report.newBrowserSession = $current.browserId -cne $request.browserId
  $report.watcherStillSame = (Get-DreamSkinProcessStartedAt -ProcessId ([int]$request.watcherPid)) -ceq $request.watcherStartedAt
  $verifyPath = Join-Path $skinRoot 'engine\scripts\verify-dream-skin.ps1'
  $screenshot = Join-Path $autoRoot ($request.route + '-restored.png')
  $verifyArgs = '-NoProfile -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File "' + $verifyPath + '" -ScreenshotPath "' + $screenshot + '"'
  $code = Invoke-AutoBackgroundProcess -FilePath (Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe') -Arguments $verifyArgs -OutputPath (Join-Path $autoRoot ($request.route + '-verify.json')) -ErrorPath (Join-Path $autoRoot ($request.route + '-verify-error.log'))
  $report.rendererVerified = $code -eq 0
  $report.screenshot = $screenshot
  $report.mainPid = $mains[0].ProcessId
  $report.browserId = $current.browserId
  $report.pass = $report.singleMainOwnsCdp -and $report.visibleMain -and $report.newBrowserSession -and $report.watcherStillSame -and $report.rendererVerified
  $report.phase = if ($report.pass) { 'passed' } else { 'failed' }
  $report.completedAt = [DateTimeOffset]::Now.ToString('o')
  Save-Report
  if (-not $report.pass) { exit 1 }
} catch {
  $report.phase = 'failed'
  $report.error = $_.Exception.Message
  Save-Report
  exit 1
}
