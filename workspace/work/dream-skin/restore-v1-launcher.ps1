[CmdletBinding()]
param([switch]$CheckOnly, [switch]$NoDialog)
$ErrorActionPreference = 'Stop'
$v1Root = $PSScriptRoot
$v1Node = Join-Path $env:LOCALAPPDATA 'CodexDreamSkin\engine\runtime\node\node.exe'
$v1Script = Join-Path $v1Root 'restore-v1.mjs'
$v1Mutex = $null
$v1Acquired = $false
$v1Success = $false
try {
  $v1Sid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value
  $v1Mutex = [System.Threading.Mutex]::new($false, "Local\CodexDreamSkin.$v1Sid.Operation")
  try { $v1Acquired = $v1Mutex.WaitOne(0) }
  catch [System.Threading.AbandonedMutexException] { $v1Acquired = $true }
  if (-not $v1Acquired) { throw 'Another Dream Skin operation is running. Please retry after it finishes.' }
  $v1Arguments = @($v1Script)
  if (-not $CheckOnly) { $v1Arguments += '--restore' }
  $v1Output = & $v1Node @v1Arguments 2>&1
  if ($LASTEXITCODE -ne 0) { throw ($v1Output -join "`n") }
  $v1Output | Write-Output
  $v1Success = $true
  if (-not $NoDialog -and -not $CheckOnly) {
    Add-Type -AssemblyName System.Windows.Forms
    [void][System.Windows.Forms.MessageBox]::Show(
      '已切回“版本一”。Dream Skin 运行时会自动刷新；未运行时，下次通过 Dream Skin 启动即可生效。恢复前的设置也已自动备份。',
      'Codex 外观 · 版本一')
  }
} catch {
  $v1Message = $_.Exception.Message
  if (-not $NoDialog -and -not $CheckOnly) {
    Add-Type -AssemblyName System.Windows.Forms
    [void][System.Windows.Forms.MessageBox]::Show($v1Message,'版本一恢复未完成')
  } else { Write-Output $v1Message }
} finally {
  if ($v1Mutex) {
    if ($v1Acquired) { $v1Mutex.ReleaseMutex() }
    $v1Mutex.Dispose()
  }
}
if (-not $v1Success) { exit 1 }
