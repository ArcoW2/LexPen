using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text;
using System.Text.Json.Nodes;

namespace LexPen;

static class Program
{
    [STAThread]
    static void Main(string[] args)
    {
        StartLog.Mark("to Main");
        ApplicationConfiguration.Initialize();
        // --delete-backups (Explorer's Delete .bak file / Delete all .bak files, plan 33): a file's backup, or every backup
        // in a folder and below it, to the Recycle Bin; no question, no window.
        if (Array.IndexOf(args, "--delete-backups") is var del and >= 0)
        {
            if (del + 1 < args.Length && Path.GetFullPath(args[del + 1]) is var path)
                Backups.Delete(File.Exists(path) ? (Backups.Of(path) is string own ? [own] : []) : Backups.In(path, true).ToList());
            return;
        }
        // --compare-left (Explorer's Select left side to compare): the left side kept, the entries rewritten, no window.
        if (Array.IndexOf(args, "--compare-left") is var at and >= 0)
        {
            if (at + 1 < args.Length) ExplorerMenu.SelectLeft(Path.GetFullPath(args[at + 1]));
            return;
        }
        // --write-elevated (docs/plans/53-PLAN-elevated-save.md): started as administrator by LexPen for a save where the
        // user may not write; writes what LexPen sends over its pipe, no window, until LexPen closes the pipe.
        if (Array.IndexOf(args, ElevatedWriter.Arg) is var ew and >= 0)
        {
            if (ew + 2 < args.Length && int.TryParse(args[ew + 2], out var pid)) ElevatedWriter.Serve(args[ew + 1], pid);
            return;
        }
        // --previewer-machine add | remove (docs/plans/56-PLAN-preview-handler.md 3.8): started as administrator by LexPen to
        // list its previewer for the whole machine (Outlook offers only those) or take it off; no window.
        if (Array.IndexOf(args, Previewer.MachineArg) is var pm and >= 0)
        {
            // Failed (not administrator after all): the LexPen that asked sees the listing unchanged and says so.
            try { if (pm + 1 < args.Length) Previewer.ListForMachine(args[pm + 1] == "add"); }
            catch (Exception ex) when (ex is UnauthorizedAccessException or System.Security.SecurityException or IOException) { }
            return;
        }
        // -Embedding: started by COM for a preview (docs/plans/56-PLAN-preview-handler.md): no window; the previews only.
        var embedding = Previewer.IsEmbedding(args);
        if (embedding) args = [];
        var (newWindow, compare, view, edit, rest) = ParseArgs(args);
        var shift = newWindow || (Control.ModifierKeys & Keys.Shift) != 0;
        var paths = rest.Select(Path.GetFullPath).ToArray();   // against this process's current folder

        // One instance per user and exe: a debug build and the published one do not meet.
        var exe = Environment.ProcessPath ?? AppContext.BaseDirectory;
        var hash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(exe.ToLowerInvariant())))[..16];
        var name = $"LexPen-{WindowsIdentity.GetCurrent().User?.Value}-{hash}";

        using var mutex = new Mutex(true, @"Local\" + name, out var owner);
        if (!owner)
        {
            if (embedding) return;   // the running LexPen serves the previews itself
            if (Send(name, paths, shift, compare, view, edit)) return;
            // The running instance is closing: wait for it, then take over.
            try { owner = mutex.WaitOne(TimeSpan.FromSeconds(5)); }
            catch (AbandonedMutexException) { owner = true; }
        }

        // The first LexPen process moves an older data folder layout over, before any window or browser starts.
        if (owner) DataFolder.Migrate(AppHost.DataDir);
        if (owner) MacroStore.MigrateLast(AppHost.DataDir);   // the last recording of before: a Macro N (plan 36)
        // The UI thread's stalls (every window shares it), in stalls.log; a control of its own to ask the thread for a
        // beat. Started before the rest of the start, so a slow start is logged with the step it was in
        // (docs/plans/60-PLAN-startup-time.md 3.7).
        var beat = new Control();
        _ = beat.Handle;   // its window handle: BeginInvoke needs one
        StallLog.Start(beat, DataFolder.StatePath(AppHost.DataDir, "stalls.log"));
        StartLog.Mark("before the host");
        AppHost app;
        using (StallLog.Doing("starting: the settings")) app = new AppHost();
        StartLog.Mark("settings");
        using (StallLog.Doing("starting: the settings watched")) app.WatchSettings();
        using (StallLog.Doing("starting: the themes")) app.WatchThemes();
        StartLog.Mark("themes");
        using (StallLog.Doing("starting: the language packs")) app.WatchLanguages();
        StartLog.Mark("language packs");
        using (StallLog.Doing("starting: the macros")) app.WatchMacros();
        using (StallLog.Doing("starting: Explorer's entries and the previewer registered"))
        {
            if (owner) app.RefreshExplorerMenu();   // a new version over the old one: Explorer's entries its way
            if (owner) app.RefreshPreviewer();   // the preview handler: its class and the extensions it shows
        }
        StartLog.Mark("macros, registered");
        using (StallLog.Doing("starting: the first window"))
        {
            if (embedding) app.EndWhenIdle();   // ends a while after the last preview, unless a window opens
            else app.Launch(paths, shift, compare, view, edit);
        }
        StartLog.Mark("window");
        if (owner) app.Listen(name);
        if (owner) Previewer.Serve(app);   // hosts' previews come to this LexPen
        Application.EnterThreadModal += ShowPointer;
        Application.LeaveThreadModal += RestorePointer;
        Application.Run(app);
        Previewer.Revoke();
        if (owner) mutex.ReleaseMutex();
    }

    // The mouse pointer over a dialog (Open, Save as, a question). Typing in the editor hides it (Windows' "Hide pointer
    // while typing"), and the browser view shows it again on a mouse move over itself only: a dialog opened from the
    // keyboard (Alt+F O) had no pointer until it closed. Shown while the dialog is open, then hidden again as it was;
    // the browser view shows it on the next move, as before. Per dialog, a dialog over a dialog included: how often it
    // was raised, lowered as often when that dialog closes.
    static readonly Stack<int> pointerRaised = new();

    static void ShowPointer(object? sender, EventArgs e)
    {
        var raised = 1;
        for (var count = ShowCursor(true); count < 0; count = ShowCursor(true)) raised++;
        pointerRaised.Push(raised);
    }

    static void RestorePointer(object? sender, EventArgs e)
    {
        if (!pointerRaised.TryPop(out var raised)) return;
        for (; raised > 0; raised--) ShowCursor(false);
    }

    [DllImport("user32.dll")]
    static extern int ShowCursor(bool show);

    // "-n" or "--new-window": a new window, as with Shift held. "-c" or "--compare": the two paths compared (two files
    // or two folders), in a new window. "--view": the files and folders in the project for viewing (Explorer's View in
    // LexPen, docs/plans/executed/PLAN-view-window.md). "--edit": as without a switch, the files in the editor whatever the
    // language opens in (Explorer's Edit in LexPen). Everything else is a file or folder.
    internal static (bool NewWindow, bool Compare, bool View, bool Edit, string[] Paths) ParseArgs(string[] args)
    {
        static bool IsNewWindow(string a) => a is "-n" or "--new-window";
        static bool IsCompare(string a) => a is "-c" or "--compare";
        static bool IsView(string a) => a == "--view";
        static bool IsEdit(string a) => a == "--edit";
        return (args.Any(IsNewWindow), args.Any(IsCompare), args.Any(IsView), args.Any(IsEdit),
            args.Where(a => !IsNewWindow(a) && !IsCompare(a) && !IsView(a) && !IsEdit(a)).ToArray());
    }

    // Hands the paths to the running instance; false when it does not answer.
    static bool Send(string name, string[] paths, bool shift, bool compare, bool view, bool edit)
    {
        try
        {
            using var client = new NamedPipeClientStream(".", name, PipeDirection.InOut, PipeOptions.CurrentUserOnly);
            client.Connect(3000);
            AllowSetForegroundWindow(-1);   // ASFW_ANY: let the running instance bring its window to the front
            var msg = new JsonObject
            {
                ["paths"] = new JsonArray(paths.Select(p => (JsonNode?)p).ToArray()),
                ["shift"] = shift,
                ["compare"] = compare,
                ["view"] = view,
                ["edit"] = edit,
                // When this launch started: the running LexPen logs the time to the files shown (StartLog).
                ["started"] = System.Diagnostics.Process.GetCurrentProcess().StartTime.ToUniversalTime().ToString("o"),
            };
            client.Write(Encoding.UTF8.GetBytes(msg.ToJsonString() + "\n"));
            using var reader = new StreamReader(client);
            return reader.ReadLine() == "ok";
        }
        catch (Exception ex) when (ex is TimeoutException or IOException) { return false; }
    }

    [DllImport("user32.dll")]
    static extern bool AllowSetForegroundWindow(int processId);
}
