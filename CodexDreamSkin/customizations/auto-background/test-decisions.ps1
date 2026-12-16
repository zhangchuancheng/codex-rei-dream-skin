$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'decision.ps1')
$cases = @(
  @{ Name='Never starts a closed application'; Values=@{HasCodex=$false}; Want='idle' },
  @{ Name='Preserves manual pause'; Values=@{HasCodex=$true;HasWindow=$true;Paused=$true}; Want='paused' },
  @{ Name='Does not reopen a closed window'; Values=@{HasCodex=$true;HasWindow=$false}; Want='waiting-for-window' },
  @{ Name='Ordinary launch is upgraded automatically'; Values=@{HasCodex=$true;HasWindow=$true}; Want='restart-with-background' },
  @{ Name='Missing injector does not restart a ready app'; Values=@{HasCodex=$true;HasWindow=$true;EndpointVerified=$true}; Want='attach' },
  @{ Name='Healthy application is left running'; Values=@{HasCodex=$true;HasWindow=$true;EndpointVerified=$true;InjectorVerified=$true}; Want='healthy' },
  @{ Name='A second plain profile cannot be reported healthy'; Values=@{HasCodex=$true;HasWindow=$true;EndpointVerified=$true;InjectorVerified=$true;MultipleInstances=$true}; Want='restart-with-background' },
  @{ Name='Failure cannot cause a restart loop'; Values=@{HasCodex=$true;HasWindow=$true;Suspended=$true}; Want='suspended-after-failure' },
  @{ Name='Disable wins over automatic repair'; Values=@{HasCodex=$true;HasWindow=$true;Disabled=$true}; Want='disabled' }
)
foreach ($case in $cases) {
  $values = $case.Values
  $actual = Get-AutoBackgroundDecision @values
  if ($actual -cne $case.Want) { throw "$($case.Name): expected $($case.Want), got $actual" }
}
. (Join-Path $PSScriptRoot 'native-process.ps1')
$shellExe = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
foreach ($expectedExit in @(0,7)) {
  $outFile = Join-Path $PSScriptRoot "test-process-$expectedExit.out"
  $errFile = Join-Path $PSScriptRoot "test-process-$expectedExit.err"
  $arguments = '-NoProfile -Command "Write-Output ''stdout-marker''; [Console]::Error.WriteLine(''stderr-marker''); exit ' + $expectedExit + '"'
  $actualExit = Invoke-AutoBackgroundProcess -FilePath $shellExe -Arguments $arguments -OutputPath $outFile -ErrorPath $errFile
  if ($null -eq $actualExit -or $actualExit -ne $expectedExit) { throw "Native exit code regression: expected $expectedExit, got $actualExit" }
  if ((Get-Content -LiteralPath $outFile -Raw).Trim() -cne 'stdout-marker') { throw 'Stdout was not preserved.' }
  if ((Get-Content -LiteralPath $errFile -Raw).Trim() -cne 'stderr-marker') { throw 'Stderr was not preserved.' }
}
[pscustomobject]@{pass=$true;decisionCases=$cases.Count;nativeProcessCases=2} | ConvertTo-Json -Compress
