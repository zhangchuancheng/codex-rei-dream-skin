$ErrorActionPreference = 'Stop'
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
& $compiler /nologo /target:winexe /platform:x64 /optimize+ /reference:System.Web.Extensions.dll "/out:$PSScriptRoot\TaskbarIdentity.exe" "$PSScriptRoot\TaskbarIdentity.cs"
if ($LASTEXITCODE -ne 0) { throw 'Taskbar identity helper compilation failed.' }
