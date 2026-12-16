$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'native-process.ps1')
$fixtureRoot = Join-Path $PSScriptRoot ('native-process-fixture-' + [guid]::NewGuid().ToString('N'))
[IO.Directory]::CreateDirectory($fixtureRoot) | Out-Null
$sourcePath = Join-Path $fixtureRoot 'fixture.cs'
$fixtureExe = Join-Path $fixtureRoot 'fixture.exe'
@'
using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
class Fixture {
    [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
    struct StartupInfo {
        public int cb; public string reserved, desktop, title;
        public int x,y,xSize,ySize,xChars,yChars,fill,flags;
        public short showWindow, reservedSize;
        public IntPtr reserved2, input, output, error;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct ProcessInformation { public IntPtr process, thread; public int pid, tid; }
    [DllImport("kernel32.dll")] static extern IntPtr GetStdHandle(int which);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]
    static extern bool CreateProcess(string app, StringBuilder args, IntPtr pa, IntPtr ta,
        bool inherit, uint flags, IntPtr env, string dir, ref StartupInfo si, out ProcessInformation pi);
    static int Main(string[] args) {
        if (args[0] == "descendant") {
            File.WriteAllText(args[1] + ".ready", Process.GetCurrentProcess().Id.ToString());
            Thread.Sleep(8000);
            Console.WriteLine("descendant-stdout-marker");
            File.WriteAllText(args[1] + ".done", "finished");
            return 0;
        }
        string exe = System.Reflection.Assembly.GetExecutingAssembly().Location;
        var si = new StartupInfo { cb=Marshal.SizeOf(typeof(StartupInfo)), flags=0x101,
            input=GetStdHandle(-10), output=GetStdHandle(-11), error=GetStdHandle(-12) };
        ProcessInformation pi;
        if (!CreateProcess(exe, new StringBuilder("\""+exe+"\" descendant \""+args[1]+"\""),
            IntPtr.Zero,IntPtr.Zero,true,0x08000000,IntPtr.Zero,null,ref si,out pi)) return 99;
        CloseHandle(pi.thread); CloseHandle(pi.process);
        var wait = Stopwatch.StartNew();
        while (!File.Exists(args[1]+".ready") && wait.ElapsedMilliseconds < 2000) Thread.Sleep(10);
        Console.WriteLine("parent-stdout-marker");
        Console.WriteLine(new string('x', 131072));
        Console.WriteLine("parent-stdout-end-marker");
        Console.Error.WriteLine("parent-stderr-marker");
        Console.Out.Flush(); Console.Error.Flush();
        return int.Parse(args[0]);
    }
}
'@ | Set-Content -LiteralPath $sourcePath -Encoding UTF8

$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
& $csc /nologo /target:exe "/out:$fixtureExe" $sourcePath
if ($LASTEXITCODE -ne 0) { throw 'Could not compile bounded regression fixture.' }

$markers = @()
try {
  $shellExe = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
  foreach ($expectedExit in @(0,7)) {
    $outputPath = Join-Path $fixtureRoot "powershell-stdout-$expectedExit.log"
    $errorPath = Join-Path $fixtureRoot "powershell-stderr-$expectedExit.log"
    $arguments = '-NoProfile -Command "Write-Output ''stdout-marker''; [Console]::Error.WriteLine(''stderr-marker''); exit ' + $expectedExit + '"'
    $actualExit = Invoke-AutoBackgroundProcess -FilePath $shellExe -Arguments $arguments -OutputPath $outputPath -ErrorPath $errorPath
    if ($actualExit -ne $expectedExit) { throw "PowerShell expected exit $expectedExit, got $actualExit" }
    if ([IO.File]::ReadAllText($outputPath).Trim() -cne 'stdout-marker') { throw 'PowerShell stdout not preserved.' }
    if ([IO.File]::ReadAllText($errorPath).Trim() -cne 'stderr-marker') { throw 'PowerShell stderr not preserved.' }
    Write-Output "PASS PowerShell exit=$expectedExit; stdout and stderr preserved."
  }
  $unicodeOutput = Join-Path $fixtureRoot 'unicode.stdout.log'
  $unicodeError = Join-Path $fixtureRoot 'unicode.stderr.log'
  $unicodeSource = '$ProgressPreference = ''SilentlyContinue''; Write-Output ([string][char]0x58C1 + [char]0x7EB8); [Console]::Error.WriteLine(([string][char]0x9519 + [char]0x8BEF))'
  $unicodeCommand = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($unicodeSource))
  $unicodeExit = Invoke-AutoBackgroundProcess -FilePath $shellExe -Arguments "-NoProfile -EncodedCommand $unicodeCommand" -OutputPath $unicodeOutput -ErrorPath $unicodeError
  if ($unicodeExit -ne 0) { throw 'Chinese marker subprocess failed.' }
  if ([IO.File]::ReadAllText($unicodeOutput).Trim() -cne ([string][char]0x58C1 + [char]0x7EB8)) { throw 'Chinese stdout was not normalized to UTF-8.' }
  if ([IO.File]::ReadAllText($unicodeError).Trim() -cne ([string][char]0x9519 + [char]0x8BEF)) { throw 'Chinese stderr was not normalized to UTF-8.' }
  Write-Output 'PASS PowerShell Chinese diagnostics preserved as UTF-8.'
  foreach ($expectedExit in @(0,7)) {
    $marker = Join-Path $fixtureRoot "child-$expectedExit"
    $markers += $marker
    $outputPath = Join-Path $fixtureRoot "stdout-$expectedExit.log"
    $errorPath = Join-Path $fixtureRoot "stderr-$expectedExit.log"
    $timer = [Diagnostics.Stopwatch]::StartNew()
    $actualExit = Invoke-AutoBackgroundProcess -FilePath $fixtureExe -Arguments "$expectedExit `"$marker`"" -OutputPath $outputPath -ErrorPath $errorPath
    $timer.Stop()
    if ($actualExit -ne $expectedExit) { throw "Expected exit $expectedExit, got $actualExit" }
    if ($timer.Elapsed.TotalSeconds -ge 3) { throw "Waited for descendant: $($timer.Elapsed.TotalSeconds) seconds." }
    if (-not (Test-Path -LiteralPath ($marker + '.ready'))) { throw 'Descendant never started.' }
    if (Test-Path -LiteralPath ($marker + '.done')) { throw 'Descendant exited before caller returned.' }
    $descendantId = [int][IO.File]::ReadAllText($marker + '.ready')
    if (-not (Get-Process -Id $descendantId -ErrorAction SilentlyContinue)) { throw 'Descendant is not still alive.' }
    $stdout = [IO.File]::ReadAllText($outputPath)
    $stderr = [IO.File]::ReadAllText($errorPath)
    $expectedStdout = "parent-stdout-marker`r`n" + ('x' * 131072) + "`r`nparent-stdout-end-marker`r`n"
    if ($stdout -cne $expectedStdout) { throw 'Parent stdout was truncated or corrupted.' }
    if ($stderr -cne "parent-stderr-marker`r`n") { throw 'Parent stderr was truncated or corrupted.' }
    Write-Output ("PASS exit={0} returned in {1:N3}s; descendant alive; full 128 KiB stdout and stderr preserved." -f $actualExit,$timer.Elapsed.TotalSeconds)
  }
} finally {
  # Fixtures always self-terminate after eight seconds. Wait before deleting their
  # exact temporary directory; never stop any live application or monitor.
  $cleanupWait = [Diagnostics.Stopwatch]::StartNew()
  while (($markers | Where-Object { -not (Test-Path -LiteralPath ($_ + '.done')) }) -and $cleanupWait.Elapsed.TotalSeconds -lt 12) {
    Start-Sleep -Milliseconds 100
  }
  $resolvedFixture = [IO.Path]::GetFullPath($fixtureRoot)
  $allowedRoot = [IO.Path]::GetFullPath($PSScriptRoot) + [IO.Path]::DirectorySeparatorChar
  if (-not $resolvedFixture.StartsWith($allowedRoot, [StringComparison]::OrdinalIgnoreCase)) { throw 'Fixture cleanup escaped test directory.' }
  if (@($markers | Where-Object { -not (Test-Path -LiteralPath ($_ + '.done')) }).Count -eq 0) {
    Start-Sleep -Milliseconds 200
    Remove-Item -LiteralPath $resolvedFixture -Recurse -Force
  }
}
