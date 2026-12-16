[CmdletBinding()]
param([switch]$Inspect, [switch]$Once)

$ErrorActionPreference = 'Stop'
$autoRoot = $PSScriptRoot
$skinRoot = [IO.Path]::GetFullPath((Join-Path $autoRoot '..\..'))
$engineScripts = Join-Path $skinRoot 'engine\scripts'
$powershellExe = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
. (Join-Path $autoRoot 'decision.ps1')
. (Join-Path $autoRoot 'native-process.ps1')
. (Join-Path $engineScripts 'common-windows.ps1')

function Write-AutoStatus {
  param([string]$Status, [string]$Detail = '')
  $key = "$Status|$Detail"
  if ($script:lastStatusKey -ceq $key) { return }
  $script:lastStatusKey = $key
  $record = [ordered]@{
    time = [DateTimeOffset]::Now.ToString('o')
    processId = $PID
    status = $Status
    detail = $Detail
  }
  $json = $record | ConvertTo-Json -Compress
  $utf8 = New-Object Text.UTF8Encoding($false)
  [IO.File]::WriteAllText((Join-Path $autoRoot 'status.json'), $json, $utf8)
  [IO.File]::AppendAllText((Join-Path $autoRoot 'activity.jsonl'), $json + "`r`n", $utf8)
}

function Get-CodexMainProcesses {
  # Only registered OpenAI.Codex processes are eligible for a restart.
  if (-not (Get-Process -Name ChatGPT -ErrorAction SilentlyContinue)) { return @() }
  return @(Get-CimInstance Win32_Process -Filter "Name = 'ChatGPT.exe'" |
    Where-Object {
      $_.CommandLine -and $_.CommandLine -notmatch '(?:^|\s)--type=' -and
      $_.ExecutablePath -match '\\WindowsApps\\OpenAI\.Codex_[^\\]+\\app\\ChatGPT\.exe$'
    })
}

function Test-RecordedInjector {
  param([AllowNull()][object]$State)
  if ($null -eq $State -or -not $State.injectorPid -or -not $State.injectorStartedAt) { return $false }
  $worker = Get-Process -Id ([int]$State.injectorPid) -ErrorAction SilentlyContinue
  if (-not $worker -or -not $worker.Path) { return $false }
  if (-not (Test-DreamSkinPathEqual -Left $worker.Path -Right "$($State.nodePath)")) { return $false }
  return (Get-DreamSkinProcessStartedAt -ProcessId $worker.Id) -ceq "$($State.injectorStartedAt)"
}

function Get-MainSignature {
  param([object[]]$Mains)
  return (@($Mains | Sort-Object ProcessId | ForEach-Object {
    "$($_.ProcessId):$($_.CreationDate.ToUniversalTime().Ticks)"
  }) -join ',')
}

function Test-CdpBelongsToMain {
  param([int]$Port, [object[]]$Mains)
  if ($Mains.Count -ne 1) { return $false }
  $listeners = @(Get-DreamSkinPortListeners -Port $Port)
  return $listeners.Count -gt 0 -and @($listeners | Where-Object {
    $_.OwningProcess -ne $Mains[0].ProcessId
  }).Count -eq 0
}

$script:lastStatusKey = ''
$sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$singleton = New-Object Threading.Mutex($false, "Local\CodexDreamSkin.$sid.AutoBackground")
$ownsMutex = $false
$suspended = $false
$failedSignature = ''
$failureDetail = ''
$observedSignature = ''
$healthySignature = ''
$lastAudit = [DateTime]::MinValue
try {
  if (-not $Inspect) {
    try { $ownsMutex = $singleton.WaitOne(0) }
    catch [Threading.AbandonedMutexException] { $ownsMutex = $true }
    if (-not $ownsMutex) { exit 0 }
    Write-AutoStatus 'watching' 'Automatically applies the existing theme when Codex is opened.'
  }

  do {
    try {
      $disabled = Test-Path -LiteralPath (Join-Path $autoRoot 'disabled')
      $paused = Test-Path -LiteralPath (Join-Path $skinRoot 'paused')
      $mains = @(Get-CodexMainProcesses)
      $hasCodex = $mains.Count -gt 0
      $hasWindow = $false
      $signature = Get-MainSignature -Mains $mains
      if ($hasCodex) {
        $visibleMains = @($mains | Where-Object {
          $handle = Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue
          $null -ne $handle -and $handle.MainWindowHandle -ne [IntPtr]::Zero
        })
        $hasWindow = $visibleMains.Count -gt 0
        $main = if ($hasWindow) { $visibleMains[0] } else { $mains[0] }
        if ($suspended -and $signature -cne $failedSignature) {
          $suspended = $false
          $failureDetail = ''
        }
      } else {
        $suspended = $false
        $healthySignature = ''
      }

      $state = $null
      $endpointVerified = $false
      $injectorVerified = $false
      $port = 9335
      if ($hasCodex -and $hasWindow -and -not $disabled -and -not $paused -and -not $suspended) {
        $state = Read-DreamSkinState -Path (Join-Path $skinRoot 'state.json')
        if ($null -ne $state -and $state.port) { $port = [int]$state.port }
        $injectorVerified = Test-RecordedInjector -State $state
        if (-not $Inspect -and $signature -ceq $healthySignature -and $injectorVerified -and
            ((Get-Date) - $lastAudit).TotalSeconds -lt 60) {
          $endpointVerified = $true
        } else {
          $install = @(Get-DreamSkinRegisteredCodexInstalls | Where-Object {
            Test-DreamSkinPathEqual -Left $_.Executable -Right $main.ExecutablePath
          })
          if ($install.Count -ne 1) { throw 'Running Codex package identity could not be verified; no restart was attempted.' }
          if (@($mains | Where-Object {
            -not (Test-DreamSkinPathEqual -Left $_.ExecutablePath -Right $install[0].Executable)
          }).Count -gt 0) { throw 'Different registered Codex versions are active; automatic merge was deferred.' }
          $identity = Get-DreamSkinVerifiedCdpIdentity -Port $port -Codex $install[0]
          $endpointVerified = $null -ne $identity -and (Test-CdpBelongsToMain -Port $port -Mains $mains)
          if ($endpointVerified -and ($null -eq $state -or $identity.BrowserId -cne "$($state.browserId)")) {
            $injectorVerified = $false
          }
          $lastAudit = Get-Date
        }
      }

      $decision = Get-AutoBackgroundDecision -Disabled $disabled -Paused $paused `
        -HasCodex $hasCodex -HasWindow $hasWindow -Suspended $suspended `
        -EndpointVerified $endpointVerified -InjectorVerified $injectorVerified `
        -MultipleInstances ($mains.Count -gt 1)
      if ($Inspect) {
        [pscustomobject]@{ decision=$decision; processSignature=$signature; port=$port;
          endpointVerified=$endpointVerified; injectorVerified=$injectorVerified;
          paused=$paused; hasWindow=$hasWindow } | ConvertTo-Json -Compress
        break
      }
      $statusDetail = if ($suspended) { $failureDetail } else { $signature }
      Write-AutoStatus $decision $statusDetail
      if ($decision -eq 'disabled') { break }
      if ($decision -eq 'healthy') { $healthySignature = $signature }

      if ($decision -in @('attach', 'restart-with-background')) {
        # A new launch must remain stable for one polling interval before repair.
        if ($signature -cne $observedSignature) {
          $observedSignature = $signature
          Write-AutoStatus 'waiting-for-stable-launch' $signature
          Start-Sleep -Seconds 3
        }
        # Respect manual theme operations rather than racing them.
        $otherApply = @(Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" |
          Where-Object { $_.CommandLine -like '*\start-dream-skin.ps1*' })
        if ($otherApply.Count -gt 0) {
          Write-AutoStatus 'waiting-for-manual-apply'
        } else {
          # Recheck the exact instance immediately before granting restart.
          $latest = @(Get-CodexMainProcesses)
          $latestSelected = Get-Process -Id $main.ProcessId -ErrorAction SilentlyContinue
          $stillVisible = $null -ne $latestSelected -and $latestSelected.MainWindowHandle -ne [IntPtr]::Zero
          if ((Get-MainSignature -Mains $latest) -ceq $signature -and $latest.Count -gt 0 -and $stillVisible) {
            $token = [Guid]::NewGuid().ToString('N')
            $startScript = Join-Path $engineScripts 'start-dream-skin.ps1'
            $arguments = '-NoProfile -STA -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File "' +
              $startScript + '" -DirectLaunch -RequireUnpaused -OperationLockTimeoutMilliseconds 1000 -ResultToken ' + $token
            if ($decision -eq 'restart-with-background') { $arguments += ' -RestartExisting' }
            Write-AutoStatus 'applying' $decision
            $applyExitCode = Invoke-AutoBackgroundProcess -FilePath $powershellExe -Arguments $arguments `
              -OutputPath (Join-Path $autoRoot 'last-apply.log') `
              -ErrorPath (Join-Path $autoRoot 'last-apply-error.log')
            $result = Read-DreamSkinStartResult -StateRoot $skinRoot -Token $token
            if ($applyExitCode -ne 0 -or $result.outcome -cne 'success') {
              throw "Background apply failed: $($result.category); exit $applyExitCode. Automatic retries are suspended until Codex closes."
            }
            Write-AutoStatus 'applied' 'The Dream Skin launcher confirmed rendered theme success.'
            $healthySignature = ''
            $restoredMains = @(Get-CodexMainProcesses)
            $restoredState = Read-DreamSkinState -Path (Join-Path $skinRoot 'state.json')
            if (-not (Test-CdpBelongsToMain -Port ([int]$restoredState.port) -Mains $restoredMains)) {
              throw 'The restored session does not exclusively own the visible Codex instance.'
            }

            # Record an independent rendered-state check for the current launch.
            $verifyScript = Join-Path $engineScripts 'verify-dream-skin.ps1'
            $verifyArgs = '-NoProfile -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File "' +
              $verifyScript + '" -ScreenshotPath "' + (Join-Path $autoRoot 'last-restored.png') + '"'
            $verifyExitCode = Invoke-AutoBackgroundProcess -FilePath $powershellExe -Arguments $verifyArgs `
              -OutputPath (Join-Path $autoRoot 'last-verify.json') `
              -ErrorPath (Join-Path $autoRoot 'last-verify-error.log')
            if ($verifyExitCode -eq 0) {
              Write-AutoStatus 'verified' 'The visible wallpaper passed the independent renderer check.'
            } else {
              throw 'Independent visible-wallpaper verification failed; inspect last-verify.json.'
            }
          }
        }
      }
    } catch {
      if ($Inspect) { throw }
      $suspended = $true
      $failedSignature = Get-MainSignature -Mains @(Get-CodexMainProcesses)
      $failureDetail = $_.Exception.Message
      $healthySignature = ''
      Write-AutoStatus 'suspended-after-failure' $failureDetail
    }
    if (-not $Once) { Start-Sleep -Seconds 3 }
  } while (-not $Once)
} finally {
  if ($ownsMutex) { $singleton.ReleaseMutex() }
  $singleton.Dispose()
}
