using System.Runtime.InteropServices;
using System.Text;

namespace LexPen;

/// <summary>
/// A text file too large to be read whole (docs/plans/51-PLAN-large-files.md, step 2): read-only for now. A line index
/// is built in the background (the byte offset of every <see cref="Every"/>th line start, not of every line), and a
/// window of lines is read and decoded on request, from the checkpoint before it. The file is kept open for reading
/// (one handle, a read at a time), shared, so another program can go on writing it and LexPen can rename it.
/// </summary>
sealed class LargeText : IDisposable
{
    /// <summary>A checkpoint every this many lines.</summary>
    public const int Every = 1000;

    /// <summary>The most bytes one window carries; a window that would be longer (a very long line) is cut there.</summary>
    public const int MaxWindowBytes = 2 << 20;

    const int Chunk = 1 << 20;
    const int SmallChunk = 64 << 10;   // looking for one line start: at most Every lines from a checkpoint

    public string Path { get; }
    public string Encoding { get; }
    public long Size { get; }

    readonly long start;    // after the byte order mark
    readonly int unit;      // bytes per code unit: 2 for UTF-16, else 1
    readonly bool bigEndian;
    readonly object gate = new();
    readonly List<long> checkpoints;   // the offset of line k * Every
    long linesKnown = 1;               // lines whose start is known (line 0 always)
    readonly CancellationTokenSource cancel = new();
    readonly FileStream reader;   // the reads of windows and lines (the index has its own)

    public bool Done { get; private set; }
    public Task Indexing { get; private set; } = Task.CompletedTask;

    LargeText(string path, string encoding, long size)
    {
        Path = path;
        Encoding = encoding;
        Size = size;
        (start, unit, bigEndian) = encoding switch
        {
            TextFile.Utf8Bom => (3L, 1, false),
            TextFile.Utf16Le => (2L, 2, false),
            TextFile.Utf16Be => (2L, 2, true),
            _ => (0L, 1, false),
        };
        checkpoints = [start];
        reader = OpenShared(path);
    }

    /// <summary>The file, its encoding found from its start: by byte order mark, else UTF-8 when its first
    /// <see cref="Probe"/> bytes are valid UTF-8, else ANSI. (The rest is not checked: a byte further on that UTF-8
    /// cannot read becomes a stand-in, as in any file.)</summary>
    public static LargeText Open(string path)
    {
        using var file = OpenShared(path);
        var head = new byte[Math.Min(file.Length, Probe)];
        file.ReadExactly(head);
        return new LargeText(path, EncodingOf(head, head.Length < file.Length), file.Length);
    }

    public const int Probe = 1 << 20;

    // `more`: the file goes on after the head, so a character cut at its end is not an error.
    internal static string EncodingOf(byte[] head, bool more)
    {
        if (head is [0xEF, 0xBB, 0xBF, ..]) return TextFile.Utf8Bom;
        if (head is [0xFF, 0xFE, ..]) return TextFile.Utf16Le;
        if (head is [0xFE, 0xFF, ..]) return TextFile.Utf16Be;
        var n = more ? Utf8Cut(head, head.Length) : head.Length;
        try { new UTF8Encoding(false, true).GetCharCount(head, 0, n); }
        catch (DecoderFallbackException) { return TextFile.Ansi; }
        return TextFile.Utf8;
    }

    // The end of the last whole UTF-8 character at or before `end`: a sequence begun before it and not finished is left out.
    static int Utf8Cut(byte[] bytes, int end)
    {
        for (var back = 1; back <= 3 && end - back >= 0; back++)
        {
            var b = bytes[end - back];
            if ((b & 0xC0) == 0x80) continue;   // a continuation byte: look further back
            var need = b >= 0xF0 ? 4 : b >= 0xE0 ? 3 : b >= 0xC0 ? 2 : 1;
            return need > back ? end - back : end;
        }
        return end;
    }

    static FileStream OpenShared(string path) =>
        new(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, 1, FileOptions.SequentialScan);

    /// <summary>Builds the line index in the background; `progress`: the percent of the file scanned, as it grows.</summary>
    public Task Index(IProgress<int>? progress = null)
    {
        var token = cancel.Token;
        return Indexing = Task.Run(() =>
        {
            using var file = OpenShared(Path);
            long count = 1, lastPercent = -1;
            ScanLineStarts(file, start, long.MaxValue, at =>
            {
                if (count % Every == 0) lock (gate) checkpoints.Add(at);
                count++;
                return true;
            }, scanned =>
            {
                token.ThrowIfCancellationRequested();
                lock (gate) linesKnown = count;
                var percent = Size == 0 ? 100 : scanned * 100 / Size;
                if (percent > lastPercent) progress?.Report((int)(lastPercent = percent));
            });
            lock (gate) { linesKnown = count; Done = true; }
        }, token);
    }

    /// <summary>The lines known so far: all of them once <see cref="Done"/>, else at least this many.</summary>
    public long Lines { get { lock (gate) return linesKnown; } }

    /// <summary>
    /// Lines <paramref name="first"/> (0-based) to <paramref name="first"/> + <paramref name="count"/>, with their line
    /// ends as in the file (the last line of the file has none). Fewer at the end of the file; none past it.
    /// `cut`: one line longer than <see cref="MaxWindowBytes"/>, cut there. `more`: the file goes on after the window.
    /// <paramref name="maxBytes"/>: the most bytes to read (a window put together from several pieces, LargeDoc).
    /// </summary>
    public (string Text, long First, int Count, bool Cut, bool More) ReadLines(long first, int count, int maxBytes = MaxWindowBytes)
    {
        lock (reader)
        {
            if (StartOf(reader, first) is not long at) return ("", first, 0, false, false);   // past the end
            var (text, n, cut, more) = ReadLinesAt(reader, at, count, maxBytes);
            return (text, first, n, cut, more);
        }
    }

    /// <summary>As <see cref="ReadLines"/>, from a line that starts at byte <paramref name="at"/> (known already: a
    /// piece of the file in LargeDoc), so no line start is looked for.</summary>
    public (string Text, int Count, bool Cut, bool More) ReadLinesAt(long at, int count, int maxBytes = MaxWindowBytes)
    {
        lock (reader) return ReadLinesAt(reader, at, count, maxBytes);
    }

    (string, int, bool, bool) ReadLinesAt(FileStream file, long at, int count, int maxBytes)
    {
        // To the start of the line after the window, or the end of the file, or the limit.
        var end = Size;
        var lines = 0;
        var limit = at + maxBytes;
        ScanLineStarts(file, at, limit, s =>
        {
            if (s > limit) return false;   // the scan reads whole chunks: a start past the limit is not taken
            lines++;
            end = s;
            return lines < count;
        });
        bool cut = false, more = true;
        if (lines < count && Size <= limit) { end = Size; lines++; more = false; }   // the end of the file: the last line, without a line end
        // Stopped by the limit: the window ends after its last whole line; one line longer than the limit is cut there.
        else if (lines == 0) { end = limit; lines = 1; cut = true; }
        var bytes = new byte[end - at];
        file.Position = at;
        file.ReadExactly(bytes);
        if (cut) Array.Resize(ref bytes, CharCut(bytes));
        return (TextFile.DecodePiece(bytes, Encoding), lines, cut, more);
    }

    // The byte offset where `line` starts (from the checkpoint before it); null past the end.
    long? StartOf(FileStream file, long line)
    {
        long from; long fromLine;
        lock (gate)
        {
            var k = (int)Math.Min(line / Every, checkpoints.Count - 1);
            from = checkpoints[k];
            fromLine = (long)k * Every;
        }
        var at = from;
        if (fromLine < line)
            ScanLineStarts(file, from, long.MaxValue, s => { fromLine++; at = s; return fromLine < line; }, chunk: SmallChunk);
        return fromLine < line ? null : at;
    }

    /// <summary>The byte offset where <paramref name="line"/> (0-based) starts; the file's size for the line after the
    /// last (as if it were there).</summary>
    public long LineStart(long line)
    {
        if (Done && line >= Lines) return Size;
        lock (reader) return StartOf(reader, line) ?? Size;
    }

    /// <summary>The bytes from <paramref name="from"/> to <paramref name="to"/>, decoded (whole characters: both on a
    /// line start or the end of the file).</summary>
    public string ReadText(long from, long to)
    {
        var bytes = new byte[to - from];
        lock (reader)
        {
            reader.Position = from;
            reader.ReadExactly(bytes);
        }
        return TextFile.DecodePiece(bytes, Encoding);
    }

    // The bytes up to the end of the last whole character (a cut window).
    int CharCut(byte[] bytes)
    {
        if (unit == 2)
        {
            var n = bytes.Length & ~1;
            if (n >= 2)
            {
                var last = bigEndian ? (bytes[n - 2] << 8) | bytes[n - 1] : (bytes[n - 1] << 8) | bytes[n - 2];
                if (last is >= 0xD800 and <= 0xDBFF) n -= 2;   // a high surrogate without its pair
            }
            return n;
        }
        return Encoding is TextFile.Utf8 or TextFile.Utf8Bom ? Utf8Cut(bytes, bytes.Length) : bytes.Length;
    }

    /// <summary>
    /// The line starts after <paramref name="from"/> (a line start itself, not reported), in order, each given to
    /// <paramref name="found"/> until it says false or the scan passes <paramref name="limit"/>. A line ends at LF, CR
    /// or CR LF, as in the editor; a line end at the very end of the file starts an empty last line there.
    /// <paramref name="chunkDone"/>: after each chunk, with the offset scanned to.
    /// </summary>
    void ScanLineStarts(FileStream file, long from, long limit, Func<long, bool> found, Action<long>? chunkDone = null, int chunk = Chunk)
    {
        var buffer = new byte[chunk];
        file.Position = from;
        var pos = from;
        var cr = false;   // the unit before was a CR: its line starts after an LF that may follow
        // The line ends in units, as they read on this machine (UTF-16 big-endian read as little-endian: swapped).
        char lf = bigEndian ? '\u0a00' : '\n', crc = bigEndian ? '\u0d00' : '\r';
        while (pos < limit)
        {
            var n = file.ReadAtLeast(buffer, Math.Min(buffer.Length, unit), throwOnEndOfStream: false);
            n -= n % unit;
            if (n == 0) break;
            for (var i = 0; i < n;)
            {
                int u = unit == 1 ? buffer[i] : MemoryMarshal.Cast<byte, char>(buffer.AsSpan(i, 2))[0];
                if (cr)
                {
                    cr = false;
                    if (u == lf) { if (!found(pos + i + unit)) return; i += unit; continue; }
                    if (!found(pos + i)) return;
                }
                if (u == crc) { cr = true; i += unit; continue; }
                if (u == lf) { if (!found(pos + i + unit)) return; i += unit; continue; }
                // To the next line end, fast.
                int next;
                if (unit == 1) next = buffer.AsSpan(i, n - i).IndexOfAny((byte)'\n', (byte)'\r');
                else
                {
                    next = MemoryMarshal.Cast<byte, char>(buffer.AsSpan(i, n - i)).IndexOfAny(lf, crc);
                    if (next >= 0) next *= 2;
                }
                if (next < 0) break;
                i += next;
            }
            pos += n;
            file.Position = pos;   // ReadAtLeast may have read an odd byte of UTF-16 too far
            chunkDone?.Invoke(pos);
        }
        if (cr && pos >= Size) found(pos);   // a CR at the very end
    }

    public void Dispose()
    {
        cancel.Cancel();
        lock (reader) reader.Dispose();
    }
}
