using System;
using System.Diagnostics;
using System.IO;
using System.Threading;

internal static class AutoBackgroundHost
{
    [STAThread]
    private static int Main(string[] args)
    {
        string root = AppDomain.CurrentDomain.BaseDirectory;
        bool routeTest = args.Length == 1 && args[0] == "verify-route";
        string disabled = Path.Combine(root, "disabled");
        string log = Path.Combine(root, routeTest ? "route-host.log" : "host.log");
        string shell = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows),
            @"System32\WindowsPowerShell\v1.0\powershell.exe");
        string arguments = "-NoProfile -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File \"" +
            Path.Combine(root, routeTest ? "verify-route.ps1" : "auto-background.ps1") + "\"";
        // This GUI-subsystem host and its worker have no console to share with Codex.
        for (int attempt = 0; attempt < (routeTest ? 1 : 3) && (routeTest || !File.Exists(disabled)); attempt++)
        {
            try
            {
                var start = new ProcessStartInfo(shell, arguments);
                start.UseShellExecute = false;
                start.CreateNoWindow = true;
                start.WindowStyle = ProcessWindowStyle.Hidden;
                start.WorkingDirectory = root;
                using (var child = Process.Start(start))
                {
                    File.AppendAllText(log, DateTimeOffset.Now.ToString("o") + " worker=" + child.Id + Environment.NewLine);
                    child.WaitForExit();
                    File.AppendAllText(log, DateTimeOffset.Now.ToString("o") + " exit=" + child.ExitCode + Environment.NewLine);
                    if (routeTest) return child.ExitCode;
                    if (child.ExitCode == 0 || File.Exists(disabled)) return 0;
                }
            }
            catch (Exception error)
            {
                File.AppendAllText(log, DateTimeOffset.Now.ToString("o") + " " + error.Message + Environment.NewLine);
            }
            Thread.Sleep(5000);
        }
        return File.Exists(disabled) ? 0 : 1;
    }
}
