using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

internal static class TaskbarIdentity
{
    const string AppId = "Codex.DreamSkin.Wallpaper";
    static readonly Guid PropertySet = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3");
    static readonly JavaScriptSerializer Json = new JavaScriptSerializer();
    [StructLayout(LayoutKind.Sequential, Pack = 4)]
    struct PropertyKey { public Guid format; public uint id; public PropertyKey(uint value) { format = PropertySet; id = value; } }
    [StructLayout(LayoutKind.Explicit, Size = 24)]
    struct Variant { [FieldOffset(0)] public ushort type; [FieldOffset(8)] public IntPtr pointer; }
    [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IPropertyStore
    {
        [PreserveSig] int GetCount(out uint count);
        [PreserveSig] int GetAt(uint index, out PropertyKey key);
        [PreserveSig] int GetValue(ref PropertyKey key, out Variant value);
        [PreserveSig] int SetValue(ref PropertyKey key, ref Variant value);
        [PreserveSig] int Commit();
    }
    [ComImport, Guid("00021401-0000-0000-C000-000000000046")] class ShellLink { }
    delegate bool EnumCallback(IntPtr window, IntPtr param);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumCallback callback, IntPtr param);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] static extern bool IsWindow(IntPtr window);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr window, StringBuilder value, int length);
    [DllImport("shell32.dll")] static extern int SHGetPropertyStoreForWindow(IntPtr window, ref Guid iid, out IPropertyStore store);
    [DllImport("shell32.dll", CharSet=CharSet.Unicode)] static extern void SHChangeNotify(uint change, uint flags, string item, IntPtr other);
    [DllImport("ole32.dll")] static extern int PropVariantClear(ref Variant value);

    static IPropertyStore WindowStore(IntPtr window)
    {
        Guid iid = typeof(IPropertyStore).GUID;
        IPropertyStore store;
        Marshal.ThrowExceptionForHR(SHGetPropertyStoreForWindow(window, ref iid, out store));
        return store;
    }
    static string Read(IPropertyStore store, uint id)
    {
        PropertyKey key = new PropertyKey(id);
        Variant value;
        Marshal.ThrowExceptionForHR(store.GetValue(ref key, out value));
        try { return value.type == 31 ? Marshal.PtrToStringUni(value.pointer) : null; }
        finally { PropVariantClear(ref value); }
    }
    static void Write(IPropertyStore store, uint id, string text)
    {
        PropertyKey key = new PropertyKey(id);
        Variant value = new Variant();
        if (text != null) { value.type = 31; value.pointer = Marshal.StringToCoTaskMemUni(text); }
        try { Marshal.ThrowExceptionForHR(store.SetValue(ref key, ref value)); }
        finally { PropVariantClear(ref value); }
    }
    static List<IntPtr> Windows(int pid)
    {
        var result = new List<IntPtr>();
        EnumWindows(delegate(IntPtr window, IntPtr unused) {
            uint owner; GetWindowThreadProcessId(window, out owner);
            if (owner != pid || !IsWindowVisible(window)) return true;
            var name = new StringBuilder(128); GetClassName(window, name, name.Capacity);
            if (name.ToString() == "Chrome_WidgetWin_1") result.Add(window);
            return true;
        }, IntPtr.Zero);
        return result;
    }
    static Process Verify(int pid, string expectedPath)
    {
        Process process = Process.GetProcessById(pid);
        if (!String.Equals(Path.GetFullPath(process.MainModule.FileName), Path.GetFullPath(expectedPath), StringComparison.OrdinalIgnoreCase))
        { process.Dispose(); throw new InvalidOperationException("Unexpected process executable."); }
        return process;
    }
    static Dictionary<uint, string> Values(string launcher, string icon)
    {
        return new Dictionary<uint, string> { { 2, "\"" + Path.GetFullPath(launcher) + "\"" }, { 3, Path.GetFullPath(icon) + ",0" }, { 4, "Codex 壁纸版" }, { 5, AppId } };
    }
    static List<object> Apply(int pid, Dictionary<uint, string> values)
    {
        var result = new List<object>();
        foreach (IntPtr window in Windows(pid))
        {
            IPropertyStore store = WindowStore(window);
            try
            {
                bool changed = false;
                foreach (var item in values)
                    if (Read(store, item.Key) != item.Value) { Write(store, item.Key, item.Value); changed = true; }
                result.Add(new { handle = window.ToInt64(), appId = Read(store, 5), icon = Read(store, 3), changed = changed });
            }
            finally { Marshal.ReleaseComObject(store); }
        }
        return result;
    }
    static void Shortcut(string file, bool change)
    {
        object link = new ShellLink();
        try
        {
            ((IPersistFile)link).Load(Path.GetFullPath(file), change ? 2 : 0);
            var store = (IPropertyStore)link;
            if (change) { Write(store, 5, AppId); Marshal.ThrowExceptionForHR(store.Commit()); ((IPersistFile)link).Save(Path.GetFullPath(file), true); SHChangeNotify(0x2000, 0x5, Path.GetFullPath(file), IntPtr.Zero); }
            Console.WriteLine(Json.Serialize(new { shortcut = file, appId = Read(store, 5) }));
        }
        finally { Marshal.ReleaseComObject(link); }
    }
    [STAThread]
    static int Main(string[] args)
    {
        try
        {
            if (args.Length == 2 && (args[0] == "--shortcut" || args[0] == "--read-shortcut")) { Shortcut(args[1], args[0] == "--shortcut"); return 0; }
            if (args.Length < 3) throw new ArgumentException("Expected --read/--apply/--watch pid exe [launcher icon ownerPid].");
            int pid = Int32.Parse(args[1]);
            using (Process process = Verify(pid, args[2]))
            {
                if (args[0] == "--read")
                {
                    var rows = new List<object>();
                    foreach (IntPtr window in Windows(pid))
                    {
                        IPropertyStore store = WindowStore(window);
                        try { rows.Add(new { handle = window.ToInt64(), appId = Read(store, 5), relaunch = Read(store, 2), icon = Read(store, 3), name = Read(store, 4) }); }
                        finally { Marshal.ReleaseComObject(store); }
                    }
                    Console.WriteLine(Json.Serialize(rows)); return 0;
                }
                if (args.Length < 5 || !File.Exists(args[3]) || !File.Exists(args[4])) throw new ArgumentException("Missing launcher or icon.");
                var values = Values(args[3], args[4]);
                if (args[0] == "--apply") { Console.WriteLine(Json.Serialize(Apply(pid, values))); return 0; }
                if (args[0] != "--watch" || args.Length != 6) throw new ArgumentException("Invalid watcher arguments.");
                using (Process owner = Process.GetProcessById(Int32.Parse(args[5])))
                using (var mutex = new Mutex(false, "Local\\CodexDreamSkin.Taskbar." + pid))
                {
                    bool owned;
                    try { owned = mutex.WaitOne(0); } catch (AbandonedMutexException) { owned = true; }
                    if (!owned) return 0;
                    try
                    {
                        while (!process.HasExited && !owner.HasExited)
                        {
                            Apply(pid, values);
                            if (process.WaitForExit(2000)) break;
                        }
                    }
                    finally { mutex.ReleaseMutex(); }
                }
            }
            return 0;
        }
        catch (Exception error) { Console.Error.WriteLine(error.ToString()); return 1; }
    }
}
