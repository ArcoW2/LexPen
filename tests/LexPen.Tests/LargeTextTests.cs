using System.Text;
using System.Text.RegularExpressions;

namespace LexPen.Tests;

// A large file read in windows of lines (docs/plans/51-PLAN-large-files.md, step 2): the line index with checkpoints and
// a window read from it, checked against the whole text split as the editor splits it (LF, CR, CR LF).
public class LargeTextTests : IDisposable
{
    readonly string dir = Path.Combine(Path.GetTempPath(), "lexpen-large-" + Guid.NewGuid().ToString("N"));

    public LargeTextTests() => Directory.CreateDirectory(dir);

    public void Dispose()
    {
        if (Directory.Exists(dir)) Directory.Delete(dir, true);
    }

    string FileOf(byte[] bytes)
    {
        var path = Path.Combine(dir, Guid.NewGuid().ToString("N") + ".txt");
        File.WriteAllBytes(path, bytes);
        return path;
    }

    // The lines as the editor has them, each with its own line end.
    static string[] LinesOf(string text) => Regex.Split(text, @"(?<=\r\n|\r(?!\n)|\n)");

    static LargeText Indexed(string path)
    {
        var large = LargeText.Open(path);
        large.Index().Wait();
        return large;
    }

    // Every window of a few sizes, from every line, against the split text.
    static void CheckWindows(LargeText large, string text)
    {
        var lines = LinesOf(text);
        Assert.Equal(lines.Length, large.Lines);
        Assert.True(large.Done);
        foreach (var count in new[] { 1, 7, LargeText.Every + 3 })
            for (var first = 0; first < lines.Length; first += Math.Max(1, lines.Length / 50))
            {
                var (got, at, n, cut, more) = large.ReadLines(first, count);
                var want = lines.Skip(first).Take(count).ToArray();
                Assert.Equal(first, at);
                Assert.Equal(want.Length, n);
                Assert.Equal(string.Concat(want), got);
                Assert.False(cut);
                Assert.Equal(first + n < lines.Length, more);
            }
        Assert.Equal(0, large.ReadLines(lines.Length + 5, 10).Count);
    }

    static string Mixed(int n)
    {
        var sb = new StringBuilder();
        string[] ends = ["\n", "\r\n", "\r", "\n"];
        for (var i = 0; i < n; i++) sb.Append($"line {i} \u00e9\u20ac").Append(i % 13 == 0 ? "" : new string('x', i % 50)).Append(ends[i % ends.Length]);
        return sb.ToString();
    }

    [Theory]
    [InlineData("\n")]
    [InlineData("\r\n")]
    [InlineData("\r")]
    public void WindowsMatchTheSplitTextForEachKindOfLineEnd(string end)
    {
        var text = string.Concat(Enumerable.Range(0, 2600).Select(i => $"line {i}{end}")) + "last";
        using var large = Indexed(FileOf(Encoding.UTF8.GetBytes(text)));
        Assert.Equal(TextFile.Utf8, large.Encoding);
        CheckWindows(large, text);
    }

    [Fact]
    public void MixedLineEndsAndAFinalLineEndGiveAnEmptyLastLine()
    {
        var text = Mixed(3100);
        using var large = Indexed(FileOf(Encoding.UTF8.GetBytes(text)));
        CheckWindows(large, text);
        Assert.Equal("", large.ReadLines(large.Lines - 1, 5).Text);
    }

    [Fact]
    public void ACrLfAcrossTheScansChunkBoundaryIsOneLineEnd()
    {
        // The CR the last byte of the first megabyte, its LF the first of the next.
        var head = new string('a', (1 << 20) - 1);
        var text = head + "\r\nb\rc\r";
        using var large = Indexed(FileOf(Encoding.ASCII.GetBytes(text)));
        CheckWindows(large, text);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void Utf16BothWays(bool bigEndian)
    {
        var text = Mixed(2200) + "\ud83d\ude00 end";
        var encoding = new UnicodeEncoding(bigEndian, true);
        using var large = Indexed(FileOf([.. encoding.GetPreamble(), .. encoding.GetBytes(text)]));
        Assert.Equal(bigEndian ? TextFile.Utf16Be : TextFile.Utf16Le, large.Encoding);
        CheckWindows(large, text);
    }

    [Fact]
    public void Utf8WithByteOrderMarkAndAnsi()
    {
        var text = Mixed(1500);
        using (var large = Indexed(FileOf([0xEF, 0xBB, 0xBF, .. Encoding.UTF8.GetBytes(text)])))
        {
            Assert.Equal(TextFile.Utf8Bom, large.Encoding);
            CheckWindows(large, text);
        }
        var ansi = "caf\u00e9\r\nna\u00efve\nend";
        using (var large = Indexed(FileOf(Encoding.Latin1.GetBytes(ansi))))
        {
            Assert.Equal(TextFile.Ansi, large.Encoding);
            CheckWindows(large, ansi);
        }
    }

    [Fact]
    public void ALineLongerThanAWindowIsCutOnACharacter()
    {
        // Three-byte characters, so the limit falls inside one.
        var text = "a\n" + string.Concat(Enumerable.Repeat("\u20ac", LargeText.MaxWindowBytes / 3 + 10)) + "\nz";
        using var large = Indexed(FileOf(Encoding.UTF8.GetBytes(text)));
        Assert.Equal(3, large.Lines);
        var (got, _, n, cut, more) = large.ReadLines(1, 2);
        Assert.True(more);
        Assert.True(cut);
        Assert.Equal(1, n);
        Assert.True(got.Length > 0 && got.All(c => c == '\u20ac'));
        Assert.Equal("z", large.ReadLines(2, 1).Text);
    }

    [Fact]
    public void AWindowOverTheLimitEndsAfterItsLastWholeLine()
    {
        var line = new string('x', 1 << 20) + "\n";   // 1 MB lines: the limit is reached after a few of them
        var text = string.Concat(Enumerable.Repeat(line, 20));
        using var large = Indexed(FileOf(Encoding.ASCII.GetBytes(text)));
        var (got, _, n, cut, more) = large.ReadLines(0, 100);
        Assert.True(more);
        Assert.False(cut);
        Assert.Equal(LargeText.MaxWindowBytes / line.Length, n);
        Assert.Equal(string.Concat(Enumerable.Repeat(line, n)), got);
        Assert.Equal(line, large.ReadLines(19, 100).Text);
    }

    [Fact]
    public void AnEmptyFileHasOneEmptyLine()
    {
        using var large = Indexed(FileOf([]));
        Assert.Equal(1, large.Lines);
        Assert.Equal(("", 0L, 1, false, false), large.ReadLines(0, 10));
    }

    [Fact]
    public void ACutUtf8CharacterAtTheEndOfTheProbeIsNotAnsi()
    {
        var head = Encoding.UTF8.GetBytes(new string('a', 10) + "\u20ac");
        Assert.Equal(TextFile.Utf8, LargeText.EncodingOf(head[..^1], more: true));
        Assert.Equal(TextFile.Ansi, LargeText.EncodingOf(head[..^1], more: false));
    }
}
