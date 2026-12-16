function Get-AutoBackgroundDecision {
  param(
    [bool]$Disabled, [bool]$Paused, [bool]$HasCodex,
    [bool]$HasWindow, [bool]$Suspended,
    [bool]$EndpointVerified, [bool]$InjectorVerified, [bool]$MultipleInstances
  )
  if ($Disabled) { return 'disabled' }
  if (-not $HasCodex) { return 'idle' }
  if ($Paused) { return 'paused' }
  if (-not $HasWindow) { return 'waiting-for-window' }
  if ($Suspended) { return 'suspended-after-failure' }
  if ($MultipleInstances) { return 'restart-with-background' }
  if ($EndpointVerified -and $InjectorVerified) { return 'healthy' }
  if ($EndpointVerified) { return 'attach' }
  return 'restart-with-background'
}
