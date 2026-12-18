namespace LexPen;

/// <summary>
/// The macros (docs/plans/executed/PLAN-macros.md 3.7): one file per macro in the data folder, macros\&lt;name&gt;.lpm, so a
/// macro is edited in a LexPen tab as any file and the files can be copied. A recording is a macro of its own, "Macro N"
/// with the lowest free number (docs/plans/executed/PLAN-macro-window.md). The ones left out of the drop-down and the
/// menus: macros\hidden.json (Hidden).
/// </summary>
static class MacroStore
{
    public const string Folder = "macros", Extension = ".lpm";
    const string Recorded = "Macro ";
    // The one last recording of before (plan 17), turned into a Macro N once (MigrateLast).
    const string Last = "~last";

    public static string Dir(string dataDir) => Path.Combine(dataDir, Folder);

    /// <summary>The file of a macro: its name encoded (FileName), or a file there whose name reads as it (one copied
    /// in by hand, "50% off.lpm"); null when the name cannot be a macro's.</summary>
    public static string? PathOf(string dataDir, string name)
    {
        if (Refusal(name) is not null) return null;
        var dir = Dir(dataDir);
        var path = Path.Combine(dir, FileName(name) + Extension);
        if (File.Exists(path) || !Directory.Exists(dir)) return path;
        return Directory.EnumerateFiles(dir, "*" + Extension)
            .FirstOrDefault(f => string.Equals(NameOf(Path.GetFileNameWithoutExtension(f)), name, StringComparison.OrdinalIgnoreCase)) ?? path;
    }

    /// <summary>Why a name cannot be a macro's, or null: only an empty one (every character is stored, FileName).</summary>
    public static string? Refusal(string name) => string.IsNullOrWhiteSpace(name) ? "a macro needs a name" : null;

    static readonly string[] DeviceNames = ["CON", "PRN", "AUX", "NUL", .. Enumerable.Range(1, 9).SelectMany(n => new[] { "COM" + n, "LPT" + n })];

    /// <summary>
    /// A macro's name as a file name (without .lpm; docs/plans/executed/PLAN-macro-names-and-tabs.md 3.1): what a file name
    /// cannot hold as %XX (two hex digits): \ / : * ? " &lt; &gt; |, the control characters and % itself; also a leading
    /// . ~ or space, a trailing . or space, and the first letter of a Windows device name (CON, CON.txt).
    /// </summary>
    public static string FileName(string name)
    {
        static string Hex(char c) => "%" + ((int)c).ToString("X2");
        var invalid = Path.GetInvalidFileNameChars();
        var sb = new System.Text.StringBuilder();
        for (var i = 0; i < name.Length; i++)
        {
            var c = name[i];
            var encode = c == '%' || c < ' ' || Array.IndexOf(invalid, c) >= 0
                || (i == 0 && (c is '.' or '~' or ' '))
                || (i == name.Length - 1 && (c is '.' or ' '));
            sb.Append(encode ? Hex(c) : c.ToString());
        }
        var stem = name.Split('.')[0];
        if (DeviceNames.Contains(stem, StringComparer.OrdinalIgnoreCase) && sb[0] != '%') sb.Remove(0, 1).Insert(0, Hex(name[0]));
        return sb.ToString();
    }

    /// <summary>A macro's name from its file name (without .lpm): every %XX one character; a % without two hex digits
    /// after it stays as it is (a file copied in by hand lists under its own name).</summary>
    public static string NameOf(string fileName) =>
        System.Text.RegularExpressions.Regex.Replace(fileName, "%([0-9A-Fa-f]{2})", m => ((char)Convert.ToInt32(m.Groups[1].Value, 16)).ToString());

    /// <summary>The macros, by name.</summary>
    public static List<string> List(string dataDir)
    {
        var dir = Dir(dataDir);
        if (!Directory.Exists(dir)) return [];
        return Directory.EnumerateFiles(dir, "*" + Extension).Select(Path.GetFileNameWithoutExtension).OfType<string>()
            .Where(f => f != Last).Select(NameOf).Where(n => Refusal(n) is null).Order(StringComparer.OrdinalIgnoreCase).ToList();
    }

    /// <summary>The name a new recording gets: "Macro N", N the lowest number no macro has.</summary>
    public static string NextName(string dataDir)
    {
        var taken = new HashSet<string>(List(dataDir), StringComparer.OrdinalIgnoreCase);
        var n = 1;
        while (taken.Contains(Recorded + n)) n++;
        return Recorded + n;
    }

    /// <summary>A recording saved as a macro of its own; gives its name.</summary>
    public static string WriteRecording(string dataDir, string text)
    {
        var name = NextName(dataDir);
        Write(dataDir, name, text);
        return name;
    }

    /// <summary>The macro written last (a recording, an edit), or null: what Play plays when nothing was played yet.</summary>
    public static string? Newest(string dataDir) =>
        List(dataDir).Select(n => (Name: n, At: File.GetLastWriteTimeUtc(PathOf(dataDir, n)!))).OrderByDescending(m => m.At)
            .Select(m => m.Name).FirstOrDefault();

    /// <summary>The last recording of before (~last.lpm) becomes a Macro N, once; gives its name, or null.</summary>
    public static string? MigrateLast(string dataDir)
    {
        var old = Path.Combine(Dir(dataDir), Last + Extension);
        if (!File.Exists(old)) return null;
        var name = NextName(dataDir);
        File.Move(old, PathOf(dataDir, name)!);
        return name;
    }

    public static string? Read(string dataDir, string name) =>
        PathOf(dataDir, name) is string path && File.Exists(path) ? File.ReadAllText(path) : null;

    public static void Write(string dataDir, string name, string text)
    {
        var path = PathOf(dataDir, name) ?? throw new ArgumentException(Refusal(name));
        Directory.CreateDirectory(Dir(dataDir));
        File.WriteAllText(path, text);
    }

    /// <summary>A macro under another name; null when done, else why not.</summary>
    public static string? Rename(string dataDir, string from, string to)
    {
        var (why, source, target) = RenameFiles(dataDir, from, to);
        if (why is not null) return why;
        File.Move(source!, target!, overwrite: true);
        Renamed(dataDir, source!, target!);
        return null;
    }

    /// <summary>The files of a rename (from, to), or why it cannot be. The host renames them as any file (AppHost.Rename),
    /// so a tab showing the macro follows.</summary>
    public static (string? Why, string? From, string? To) RenameFiles(string dataDir, string from, string to)
    {
        if (Refusal(to) is string why) return (why, null, null);
        var source = PathOf(dataDir, from);
        if (source is null || !File.Exists(source)) return ($"there is no macro \"{from}\"", null, null);
        var target = PathOf(dataDir, to)!;
        if (File.Exists(target) && !string.Equals(source, target, StringComparison.OrdinalIgnoreCase)) return ($"a macro \"{to}\" exists already", null, null);
        return (null, source, target);
    }

    public static void Delete(string dataDir, string name)
    {
        if (PathOf(dataDir, name) is string path && File.Exists(path)) File.Delete(path);
        if (Hidden(dataDir).Any(n => string.Equals(n, name, StringComparison.OrdinalIgnoreCase))) SetHidden(dataDir, name, false);
    }

    // ---------- Hidden: left out of the drop-down and the menus (Manage's checkbox) ----------
    // The names in macros\hidden.json (no file: every macro shown). A hidden macro keeps working: F1, its key, Play.
    const string HiddenName = "hidden.json";
    static string HiddenPath(string dataDir) => Path.Combine(Dir(dataDir), HiddenName);

    /// <summary>The hidden macros, by name.</summary>
    public static List<string> Hidden(string dataDir)
    {
        try { return System.Text.Json.JsonSerializer.Deserialize<List<string>>(File.ReadAllText(HiddenPath(dataDir))) ?? []; }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or System.Text.Json.JsonException) { return []; }
    }

    public static void SetHidden(string dataDir, string name, bool hidden)
    {
        var list = Hidden(dataDir).Where(n => !string.Equals(n, name, StringComparison.OrdinalIgnoreCase)).ToList();
        if (hidden) list.Add(name);
        var path = HiddenPath(dataDir);
        if (list.Count == 0)
        {
            if (File.Exists(path)) File.Delete(path);
            return;
        }
        Directory.CreateDirectory(Dir(dataDir));
        File.WriteAllText(path, System.Text.Json.JsonSerializer.Serialize(list));
    }

    /// <summary>A file renamed (AppHost.Rename, so also Give name...) or deleted (`to` null): a hidden macro's file, its
    /// new name hidden in its place; gone, it is no longer listed as hidden.</summary>
    public static void Renamed(string dataDir, string from, string? to)
    {
        var name = MacroName(dataDir, from);
        if (name is null || !Hidden(dataDir).Any(n => string.Equals(n, name, StringComparison.OrdinalIgnoreCase))) return;
        SetHidden(dataDir, name, false);
        if (to is not null && MacroName(dataDir, to) is string renamed) SetHidden(dataDir, renamed, true);
    }

    // The macro a file is (a .lpm in the macros folder), or null.
    static string? MacroName(string dataDir, string path)
    {
        var folder = Path.GetDirectoryName(Path.GetFullPath(path));
        if (!path.EndsWith(Extension, StringComparison.OrdinalIgnoreCase)
            || !string.Equals(folder, Path.GetFullPath(Dir(dataDir)).TrimEnd(Path.DirectorySeparatorChar), StringComparison.OrdinalIgnoreCase)) return null;
        return NameOf(Path.GetFileNameWithoutExtension(path));
    }
}
