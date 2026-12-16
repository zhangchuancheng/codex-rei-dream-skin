using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Management;
using System.Net;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

internal static class CodexWallpaper {
    [DllImport("iphlpapi.dll", SetLastError=true)]
    private static extern uint GetExtendedTcpTable(IntPtr table, ref int size, bool sorted, int family, int kind, uint reserved);
    [DllImport("shell32.dll", CharSet=CharSet.Unicode)]
    private static extern int SetCurrentProcessExplicitAppUserModelID(string id);
    private static readonly JavaScriptSerializer Json = new JavaScriptSerializer();

    private static List<object> Listeners(int port) {
        var result = new List<object>();
        int size=0;
        GetExtendedTcpTable(IntPtr.Zero,ref size,false,2,5,0);
        IntPtr table=Marshal.AllocHGlobal(size);
        try {
            uint error=GetExtendedTcpTable(table,ref size,false,2,5,0);
            if(error!=0) throw new Win32Exception((int)error);
            int count=Marshal.ReadInt32(table);
            for(int i=0;i<count;i++) {
                IntPtr row=IntPtr.Add(table,4+i*24);
                int state=Marshal.ReadInt32(row);
                int networkPort=Marshal.ReadInt32(row,8);
                int localPort=((networkPort&255)<<8)|((networkPort>>8)&255);
                if(state!=2 || localPort!=port) continue;
                byte[] address=BitConverter.GetBytes(Marshal.ReadInt32(row,4));
                result.Add(new {pid=Marshal.ReadInt32(row,20),address=new IPAddress(address).ToString(),port=localPort});
            }
        } finally {Marshal.FreeHGlobal(table);}
        return result;
    }

    private static List<object> Mains(string expectedPath) {
        var result=new List<object>();
        using(var query=new ManagementObjectSearcher("SELECT ProcessId,ExecutablePath,CommandLine FROM Win32_Process WHERE Name='ChatGPT.exe'"))
        using(var rows=query.Get()) {
            foreach(ManagementObject row in rows) {
                string file=Convert.ToString(row["ExecutablePath"]);
                string command=Convert.ToString(row["CommandLine"]);
                if(!String.Equals(file,expectedPath,StringComparison.OrdinalIgnoreCase) || command.Contains("--type=")) continue;
                int pid=Convert.ToInt32(row["ProcessId"]);
                try {using(var p=Process.GetProcessById(pid)) {
                    result.Add(new {pid=pid,path=file,commandLine=command,startedAt=p.StartTime.ToUniversalTime().ToString("o"),hasWindow=p.MainWindowHandle!=IntPtr.Zero});
                }} catch(ArgumentException) {}
            }
        }
        return result;
    }
    private static Dictionary<string,object> ReadManifest(string root) {
        string path=Path.Combine(root,"launch-manifest.json");
        Dictionary<string,object> data=null;
        try {data=Json.Deserialize<Dictionary<string,object>>(File.ReadAllText(path));} catch {}
        bool refresh=data==null || !File.Exists(Convert.ToString(data["codexExe"])) ||
            !File.Exists(Convert.ToString(data["nodePath"])) || (DateTime.UtcNow-File.GetLastWriteTimeUtc(path)).TotalHours>24;
        if(refresh) {
            string shell=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows),@"System32\WindowsPowerShell\v1.0\powershell.exe");
            var start=new ProcessStartInfo(shell,"-NoProfile -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File \""+Path.Combine(root,"resolve-launch.ps1")+"\"");
            start.UseShellExecute=false;start.CreateNoWindow=true;start.WindowStyle=ProcessWindowStyle.Hidden;
            using(var resolver=Process.Start(start)){resolver.WaitForExit();if(resolver.ExitCode!=0)throw new Exception("无法定位已安装的 Codex，请检查 resolve-launch.ps1。");}
            data=Json.Deserialize<Dictionary<string,object>>(File.ReadAllText(path));
        }
        string packageRoot=Convert.ToString(data["codexPackageRoot"]);
        string executable=Convert.ToString(data["codexExe"]);
        string windowsApps=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"WindowsApps")+Path.DirectorySeparatorChar;
        if(!packageRoot.StartsWith(windowsApps+"OpenAI.Codex_",StringComparison.OrdinalIgnoreCase) ||
            !String.Equals(Path.Combine(packageRoot,@"app\ChatGPT.exe"),executable,StringComparison.OrdinalIgnoreCase))
            throw new Exception("Codex 启动目标校验失败。");
        return data;
    }

    [STAThread] private static int Main(string[] args) {
        string root=AppDomain.CurrentDomain.BaseDirectory;
        try {
            if(args.Length==1 && args[0]=="--verify-route") {
                string shell=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows),@"System32\WindowsPowerShell\v1.0\powershell.exe");
                var start=new ProcessStartInfo(shell,"-NoProfile -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File \""+Path.Combine(root,"verify-direct-route.ps1")+"\"");
                start.UseShellExecute=false;start.CreateNoWindow=true;start.WindowStyle=ProcessWindowStyle.Hidden;
                using(var verifier=Process.Start(start)){verifier.WaitForExit();return verifier.ExitCode;}
            }
            if(args.Length==2 && args[0]=="--process") {
                using(var p=Process.GetProcessById(Int32.Parse(args[1])))
                    Console.WriteLine(Json.Serialize(new {pid=p.Id,path=p.MainModule.FileName,startedAt=p.StartTime.ToUniversalTime().ToString("o")}));
                return 0;
            }
            if(args.Length==3 && args[0]=="--inspect") {
                Console.WriteLine(Json.Serialize(new {mains=Mains(args[2]),listeners=Listeners(Int32.Parse(args[1]))}));
                return 0;
            }
            SetCurrentProcessExplicitAppUserModelID("com.openai.codex");
            string sid=WindowsIdentity.GetCurrent().User.Value;
            using(var mutex=new Mutex(false,"Local\\CodexWallpaper.DirectStart."+sid)) {
                bool owned=false;
                try {try{owned=mutex.WaitOne(0);}catch(AbandonedMutexException){owned=true;}
                    if(!owned)return 0;
                    var manifest=ReadManifest(root);
                    var start=new ProcessStartInfo(Convert.ToString(manifest["nodePath"]),"\""+Path.Combine(root,"direct-start.mjs")+"\"");
                    start.UseShellExecute=false;start.CreateNoWindow=true;start.WindowStyle=ProcessWindowStyle.Hidden;start.WorkingDirectory=root;
                    using(var controller=Process.Start(start)) {
                        controller.WaitForExit();
                        if(controller.ExitCode!=0) {
                            string errorPath=Path.Combine(root,"last-error.txt");
                            string message=File.Exists(errorPath)?File.ReadAllText(errorPath):"壁纸启动未完成，请查看启动记录。";
                            MessageBox.Show(message,"Codex 壁纸启动",MessageBoxButtons.OK,MessageBoxIcon.Information);
                        }
                        return controller.ExitCode;
                    }
                } finally {if(owned)mutex.ReleaseMutex();}
            }
        } catch(Exception error) {
            File.AppendAllText(Path.Combine(root,"host-error.log"),DateTimeOffset.Now.ToString("o")+" "+error+Environment.NewLine);
            if(args.Length>0){Console.Error.WriteLine(error.Message);return 1;}
            MessageBox.Show(error.Message,"Codex 壁纸启动",MessageBoxButtons.OK,MessageBoxIcon.Information);return 1;
        }
    }
}
