[CmdletBinding()]
param([switch]$Inspect)

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'

$launcherPath = Join-Path $PSScriptRoot 'CodexWallpaper.exe'
$shortcutIconPath = Join-Path $PSScriptRoot 'CodexWallpaper.ico'
$backupDirectory = Join-Path $PSScriptRoot 'backups'
$desktopDirectory = [Environment]::GetFolderPath('Desktop')
$programsDirectory = [Environment]::GetFolderPath('Programs')
$applicationId = 'com.openai.codex'
$packageApplicationId = 'OpenAI.Codex_2p2nqsd0c76g0!App'
# Keep the ordinary app's ChatGPT shortcut available alongside the wallpaper entry.
$shortcutDefinitions = @(
  [pscustomobject]@{ Name = 'desktop-codex-wallpaper'; Path = (Join-Path $desktopDirectory 'Codex Wallpaper.lnk') },
  [pscustomobject]@{ Name = 'start-menu-codex-wallpaper'; Path = (Join-Path $programsDirectory 'Codex Wallpaper.lnk') }
)

function Get-ShortcutDetails {
  param([Parameter(Mandatory = $true)][string]$Path)
  if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
    return [pscustomobject]@{ path = $Path; exists = $false; target = $null; arguments = $null; appUserModelId = $null; icon = $null }
  }
  $wscriptShell = New-Object -ComObject WScript.Shell
  $shellApplication = New-Object -ComObject Shell.Application
  $shortcut = $null
  $folder = $null
  $item = $null
  try {
    $shortcut = $wscriptShell.CreateShortcut($Path)
    $folder = $shellApplication.NameSpace([IO.Path]::GetDirectoryName($Path))
    if ($null -eq $folder) { throw "Cannot inspect shortcut directory: $Path" }
    $item = $folder.ParseName([IO.Path]::GetFileName($Path))
    if ($null -eq $item) { throw "Cannot inspect shortcut: $Path" }
    return [pscustomobject]@{
      path = $Path
      exists = $true
      target = [string]$shortcut.TargetPath
      arguments = [string]$shortcut.Arguments
      appUserModelId = [string]$item.ExtendedProperty('System.AppUserModel.ID')
      icon = [string]$shortcut.IconLocation
    }
  } finally {
    foreach ($comObject in @($item, $folder, $shortcut, $shellApplication, $wscriptShell)) {
      if ($null -ne $comObject -and [Runtime.InteropServices.Marshal]::IsComObject($comObject)) {
        [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($comObject)
      }
    }
  }
}

function Get-PackagePinInventory {
  $taskbandPath = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Taskband'
  $matches = @()
  $readable = Test-Path -LiteralPath $taskbandPath
  if ($readable) {
    $taskband = Get-ItemProperty -LiteralPath $taskbandPath
    foreach ($name in @('Favorites', 'FavoritesResolve')) {
      $property = $taskband.PSObject.Properties[$name]
      if ($null -ne $property -and $property.Value -is [byte[]]) {
        if ([Text.Encoding]::Unicode.GetString($property.Value).Contains($packageApplicationId)) {
          $matches += $name
        }
      }
    }
  }
  return [pscustomobject]@{
    packageApplicationId = $packageApplicationId
    registryReadable = $readable
    packagePinRecorded = ($matches.Count -gt 0)
    matchingValues = $matches
    note = 'Read-only inventory. This installer does not change taskbar pins; replace the old package pin with the new desktop shortcut manually.'
  }
}

if ($Inspect) {
  [pscustomobject]@{
    launcher = $launcherPath
    launcherExists = (Test-Path -LiteralPath $launcherPath -PathType Leaf)
    shortcuts = @($shortcutDefinitions | ForEach-Object { Get-ShortcutDetails -Path $_.Path })
    taskbar = Get-PackagePinInventory
  } | ConvertTo-Json -Depth 6
  return
}

if (-not (Test-Path -LiteralPath $launcherPath -PathType Leaf)) {
  throw "The GUI launcher must be built before installing shortcuts: $launcherPath"
}
$codexPackage = Get-AppxPackage -Name 'OpenAI.Codex' | Sort-Object { [version]$_.Version } -Descending | Select-Object -First 1
if ($null -eq $codexPackage -or $codexPackage.PackageFamilyName -cne 'OpenAI.Codex_2p2nqsd0c76g0') {
  throw 'The current user has no matching registered Codex package.'
}
$codexExecutable = Join-Path $codexPackage.InstallLocation 'app\ChatGPT.exe'
if (-not (Test-Path -LiteralPath $codexExecutable -PathType Leaf)) {
  throw "The registered Codex executable was not found: $codexExecutable"
}

# Use a distinct wallpaper icon outside the versioned Store package directory.
# Preserve the visual distinction from the ordinary Codex entry after updates.
if (-not (Test-Path -LiteralPath $shortcutIconPath -PathType Leaf)) {
  $iconSource = Join-Path $PSScriptRoot '..\..\engine\assets\codex-dream-skin.ico'
  if (-not (Test-Path -LiteralPath $iconSource -PathType Leaf)) {
    throw "The wallpaper application icon was not found: $iconSource"
  }
  [IO.File]::Copy($iconSource, $shortcutIconPath, $false)
}

if (-not ('CodexWallpaperShortcuts.ShellLinkProperties' -as [type])) {
  Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;

namespace CodexWallpaperShortcuts {
    [ComImport, Guid("00021401-0000-0000-C000-000000000046")]
    internal class ShellLink { }

    [StructLayout(LayoutKind.Sequential)]
    internal struct PropertyKey {
        public Guid FormatId;
        public uint PropertyId;
        public PropertyKey(Guid formatId, uint propertyId) {
            FormatId = formatId;
            PropertyId = propertyId;
        }
    }

    [StructLayout(LayoutKind.Sequential)]
    internal struct CountedArray {
        public uint Count;
        public IntPtr Elements;
    }

    [StructLayout(LayoutKind.Explicit)]
    internal struct PropertyVariantValue {
        [FieldOffset(0)] public IntPtr StringPointer;
        [FieldOffset(0)] public CountedArray Array;
    }

    [StructLayout(LayoutKind.Sequential)]
    internal struct PropertyVariant {
        public ushort VariantType;
        public ushort Reserved1;
        public ushort Reserved2;
        public ushort Reserved3;
        public PropertyVariantValue Value;
    }

    [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IPropertyStore {
        [PreserveSig] int GetCount(out uint count);
        [PreserveSig] int GetAt(uint index, out PropertyKey key);
        [PreserveSig] int GetValue(ref PropertyKey key, out PropertyVariant value);
        [PreserveSig] int SetValue(ref PropertyKey key, ref PropertyVariant value);
        [PreserveSig] int Commit();
    }

    public static class ShellLinkProperties {
        public static void SetApplicationId(string path, string applicationId) {
            object link = new ShellLink();
            IntPtr text = IntPtr.Zero;
            try {
                IPersistFile file = (IPersistFile)link;
                file.Load(path, 2); // STGM_READWRITE
                IPropertyStore store = (IPropertyStore)link;
                PropertyKey key = new PropertyKey(new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), 5);
                text = Marshal.StringToCoTaskMemUni(applicationId);
                PropertyVariant value = new PropertyVariant();
                value.VariantType = 31; // VT_LPWSTR
                value.Value.StringPointer = text;
                Marshal.ThrowExceptionForHR(store.SetValue(ref key, ref value));
                Marshal.ThrowExceptionForHR(store.Commit());
                file.Save(path, true);
            } finally {
                if (text != IntPtr.Zero) Marshal.FreeCoTaskMem(text);
                if (Marshal.IsComObject(link)) Marshal.FinalReleaseComObject(link);
            }
        }
    }
}
'@
}

function Save-OriginalShortcut {
  param([Parameter(Mandatory = $true)]$Definition)
  $backupPath = Join-Path $backupDirectory ($Definition.Name + '.original.lnk')
  $recordPath = Join-Path $backupDirectory ($Definition.Name + '.original.json')
  if (Test-Path -LiteralPath $recordPath -PathType Leaf) {
    $record = Get-Content -LiteralPath $recordPath -Raw | ConvertFrom-Json
    if ([string]$record.originalPath -cne [string]$Definition.Path) { throw "Unexpected original shortcut record: $recordPath" }
    if ($record.originalExisted) {
      if ([string]$record.backupPath -cne $backupPath -or -not (Test-Path -LiteralPath $backupPath -PathType Leaf)) {
        throw "The original shortcut backup is missing or has an unexpected path: $recordPath"
      }
      if ((Get-FileHash -LiteralPath $backupPath -Algorithm SHA256).Hash -cne [string]$record.sha256) {
        throw "The original shortcut backup no longer matches its saved hash: $backupPath"
      }
    }
    return
  }

  # A surviving backup without its record may be from an interrupted first install.
  # Never overwrite it with a shortcut that might already be customized.
  $originalExisted = (Test-Path -LiteralPath $backupPath -PathType Leaf) -or (Test-Path -LiteralPath $Definition.Path -PathType Leaf)
  if ($originalExisted -and -not (Test-Path -LiteralPath $backupPath -PathType Leaf)) {
    [IO.File]::Copy($Definition.Path, $backupPath, $false)
  }
  $record = [pscustomobject]@{
    schemaVersion = 1
    savedAtUtc = [DateTime]::UtcNow.ToString('o')
    originalPath = $Definition.Path
    originalExisted = $originalExisted
    backupPath = $(if ($originalExisted) { $backupPath } else { $null })
    sha256 = $(if ($originalExisted) { (Get-FileHash -LiteralPath $backupPath -Algorithm SHA256).Hash } else { $null })
  }
  $bytes = [Text.UTF8Encoding]::new($false).GetBytes(($record | ConvertTo-Json -Depth 4))
  $stream = [IO.File]::Open($recordPath, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
  try { $stream.Write($bytes, 0, $bytes.Length) } finally { $stream.Dispose() }
}

function Install-LauncherShortcut {
  param([Parameter(Mandatory = $true)]$Definition)
  $directory = [IO.Path]::GetDirectoryName($Definition.Path)
  if (-not (Test-Path -LiteralPath $directory -PathType Container)) { throw "Shortcut directory does not exist: $directory" }
  $temporaryPath = Join-Path $directory ('.codex-wallpaper-' + [Guid]::NewGuid().ToString('N') + '.lnk')
  $wscriptShell = New-Object -ComObject WScript.Shell
  $shortcut = $null
  try {
    $shortcut = $wscriptShell.CreateShortcut($temporaryPath)
    $shortcut.TargetPath = $launcherPath
    $shortcut.Arguments = ''
    $shortcut.WorkingDirectory = $PSScriptRoot
    $shortcut.WindowStyle = 1
    $shortcut.IconLocation = $shortcutIconPath + ',0'
    $shortcut.Description = 'Open Codex with the saved wallpaper.'
    $shortcut.Save()
    [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($shortcut)
    $shortcut = $null
    [CodexWallpaperShortcuts.ShellLinkProperties]::SetApplicationId($temporaryPath, $applicationId)
    $details = Get-ShortcutDetails -Path $temporaryPath
    if ($details.target -ine $launcherPath -or $details.arguments -cne '' -or $details.appUserModelId -cne $applicationId -or $details.icon -ine ($shortcutIconPath + ',0')) {
      throw "The new shortcut did not retain its target and application identity: $temporaryPath"
    }
    if (Test-Path -LiteralPath $Definition.Path -PathType Leaf) {
      # PowerShell 5.1 coerces $null to an empty String for this overload.
      # NullString passes the actual null backup name expected by File.Replace.
      [IO.File]::Replace($temporaryPath, $Definition.Path, [NullString]::Value)
    } else {
      [IO.File]::Move($temporaryPath, $Definition.Path)
    }
    Get-ShortcutDetails -Path $Definition.Path
  } finally {
    if ($null -ne $shortcut) { [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($shortcut) }
    [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($wscriptShell)
    if (Test-Path -LiteralPath $temporaryPath -PathType Leaf) { Remove-Item -LiteralPath $temporaryPath -Force }
  }
}

$mutex = New-Object Threading.Mutex($false, 'Local\CodexDreamSkin.DirectStart.Shortcuts')
$lockHeld = $false
try {
  try { $lockHeld = $mutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $lockHeld = $true }
  if (-not $lockHeld) { throw 'Another shortcut installation is already running.' }
  [void][IO.Directory]::CreateDirectory($backupDirectory)
  foreach ($definition in $shortcutDefinitions) { Save-OriginalShortcut -Definition $definition }
  $installed = @($shortcutDefinitions | ForEach-Object { Install-LauncherShortcut -Definition $_ })
  [pscustomobject]@{
    installed = $installed
    backupDirectory = $backupDirectory
    taskbar = Get-PackagePinInventory
  } | ConvertTo-Json -Depth 6
} finally {
  if ($lockHeld) { $mutex.ReleaseMutex() }
  $mutex.Dispose()
}
