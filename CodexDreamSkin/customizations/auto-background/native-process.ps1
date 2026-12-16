# A GUI or daemon may inherit the launcher's standard handles. Redirect directly
# to files so completion depends on the launcher, never on descendant pipe EOF.
if (-not ('DreamSkin.AutoBackground.NativeProcessV2' -as [type])) {
  Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

namespace DreamSkin.AutoBackground {
    public static class NativeProcessV2 {
        [StructLayout(LayoutKind.Sequential)]
        private struct SecurityAttributes {
            public int Length;
            public IntPtr SecurityDescriptor;
            [MarshalAs(UnmanagedType.Bool)] public bool InheritHandle;
        }
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        private struct StartupInfo {
            public int Size;
            public string Reserved, Desktop, Title;
            public int X, Y, XSize, YSize, XCountChars, YCountChars, FillAttribute, Flags;
            public short ShowWindow, Reserved2Size;
            public IntPtr Reserved2, StandardInput, StandardOutput, StandardError;
        }
        [StructLayout(LayoutKind.Sequential)]
        private struct ProcessInformation {
            public IntPtr Process, Thread;
            public int ProcessId, ThreadId;
        }
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern IntPtr CreateFile(string name, uint access, uint share,
            ref SecurityAttributes attributes, uint disposition, uint flags, IntPtr template);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool CreateProcess(string application, StringBuilder commandLine,
            IntPtr processAttributes, IntPtr threadAttributes, bool inheritHandles, uint flags,
            IntPtr environment, string directory, ref StartupInfo startup,
            out ProcessInformation process);
        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern uint WaitForSingleObject(IntPtr handle, uint milliseconds);
        [DllImport("kernel32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool GetExitCodeProcess(IntPtr process, out uint exitCode);
        [DllImport("kernel32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool CloseHandle(IntPtr handle);
        [DllImport("kernel32.dll")]
        private static extern uint GetOEMCP();

        private static IntPtr Open(string path, uint access, uint disposition) {
            var attributes = new SecurityAttributes {
                Length = Marshal.SizeOf(typeof(SecurityAttributes)), InheritHandle = true
            };
            // Descendants may keep the files open while diagnostics are read or
            // a subsequent launch replaces the logs.
            IntPtr handle = CreateFile(path, access, 7, ref attributes, disposition, 0x80, IntPtr.Zero);
            if (handle == new IntPtr(-1)) throw new Win32Exception(Marshal.GetLastWin32Error(), "Cannot open process stream: " + path);
            return handle;
        }
        private static void Snapshot(string capture, string destination, Encoding encoding) {
            using (var source = new FileStream(capture, FileMode.Open, FileAccess.Read,
                FileShare.ReadWrite | FileShare.Delete))
            using (var snapshot = new MemoryStream()) {
                // Bound the snapshot at direct-child completion even if a daemon
                // continues to write. The parent has already flushed and exited.
                long remaining = source.Length;
                byte[] buffer = new byte[8192];
                while (remaining > 0) {
                    int count = source.Read(buffer, 0, (int)Math.Min(remaining, buffer.Length));
                    if (count == 0) break;
                    snapshot.Write(buffer, 0, count);
                    remaining -= count;
                }
                snapshot.Position = 0;
                // Preserve the original helper's UTF-8 diagnostic-file contract.
                using (var reader = new StreamReader(snapshot, encoding, true))
                    File.WriteAllText(destination, reader.ReadToEnd(), new UTF8Encoding(false));
            }
        }
        private static void DeleteCapture(string capture) {
            // Inherited file handles permit deletion; Windows reclaims the
            // temporary capture when the final descendant closes its handle.
            try { File.Delete(capture); } catch (IOException) { }
        }
        public static int Run(string executable, string arguments, string outputPath, string errorPath) {
            IntPtr input = IntPtr.Zero, output = IntPtr.Zero, error = IntPtr.Zero;
            var process = new ProcessInformation();
            string captureId = "." + Guid.NewGuid().ToString("N") + ".capture";
            string outputCapture = outputPath + captureId, errorCapture = errorPath + captureId;
            // With CREATE_NO_WINDOW, Windows PowerShell initializes its console
            // encoding from the system OEM page, independent of our host console.
            Encoding encoding = String.Equals(Path.GetFileName(executable), "powershell.exe", StringComparison.OrdinalIgnoreCase)
                ? Encoding.GetEncoding((int)GetOEMCP()) : Console.OutputEncoding;
            try {
                input = Open("NUL", 0x80000000, 3);
                output = Open(outputCapture, 0x40000000, 2);
                error = Open(errorCapture, 0x40000000, 2);
                var startup = new StartupInfo {
                    Size = Marshal.SizeOf(typeof(StartupInfo)), Flags = 0x101,
                    ShowWindow = 0, StandardInput = input, StandardOutput = output, StandardError = error
                };
                var command = new StringBuilder("\"" + executable + "\" " + arguments);
                // CREATE_NO_WINDOW is the native equivalent of CreateNoWindow=true.
                if (!CreateProcess(executable, command, IntPtr.Zero, IntPtr.Zero, true,
                    0x08000000, IntPtr.Zero, null, ref startup, out process))
                    throw new Win32Exception(Marshal.GetLastWin32Error(), "Could not start background process.");
                if (WaitForSingleObject(process.Process, 0xFFFFFFFF) != 0)
                    throw new Win32Exception(Marshal.GetLastWin32Error(), "Could not wait for background process.");
                uint exitCode;
                if (!GetExitCodeProcess(process.Process, out exitCode))
                    throw new Win32Exception(Marshal.GetLastWin32Error(), "Could not read background process exit code.");
                // Stable final logs have no inherited handles. Ordinary
                // ReadAllText and later launches remain safe while daemons live.
                Snapshot(outputCapture, outputPath, encoding);
                Snapshot(errorCapture, errorPath, encoding);
                return unchecked((int)exitCode);
            } finally {
                if (process.Thread != IntPtr.Zero) CloseHandle(process.Thread);
                if (process.Process != IntPtr.Zero) CloseHandle(process.Process);
                if (input != IntPtr.Zero) CloseHandle(input);
                if (output != IntPtr.Zero) CloseHandle(output);
                if (error != IntPtr.Zero) CloseHandle(error);
                DeleteCapture(outputCapture);
                DeleteCapture(errorCapture);
            }
        }
    }
}
'@
}

function Invoke-AutoBackgroundProcess {
  param(
    [Parameter(Mandatory=$true)][string]$FilePath,
    [Parameter(Mandatory=$true)][string]$Arguments,
    [Parameter(Mandatory=$true)][string]$OutputPath,
    [Parameter(Mandatory=$true)][string]$ErrorPath
  )
  return [DreamSkin.AutoBackground.NativeProcessV2]::Run(
    $FilePath, $Arguments, [IO.Path]::GetFullPath($OutputPath), [IO.Path]::GetFullPath($ErrorPath))
}
