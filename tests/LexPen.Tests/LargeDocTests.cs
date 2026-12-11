using System.Text;
using System.Text.RegularExpressions;

namespace LexPen.Tests;

// A large file edited (docs/plans/51-PLAN-large-files.md, step 3): the piece table checked against the same edits on a
// plain string, split into lines as the editor splits it (LF, CR, CR LF); undo and redo back to each text.
public class LargeDocTests : IDisposable
{
    readonly string dir = Path.Combine(Path.GetTempPath(), "lexpen-largedoc-" + Guid.NewGuid().ToString("N"));

    public LargeDocTests() => Directory.CreateDirectory(dir);

    public void Dispose()
    {
        if (Directory.Exists(dir)) Directory.Delete(dir, true);
    }

    LargeDoc DocOf(byte[] bytes)
    {
        var path = Path.Combine(dir, Guid.NewGuid().ToString("N") + ".txt");
        File.WriteAllBytes(path, bytes);
        var file = LargeText.Open(path);
        file.Index().Wait();
        return new LargeDoc(file);
    }

    static string[] LinesOf(string text) => Regex.Split(text, @"(?<=\r\n|\r(?!\n)|\n)");

    static int ContentLength(string line) => line.EndsWith("\r\n") ? line.Length - 2 : line.EndsWith('\n') || line.EndsWith('\r') ? line.Length - 1 : line.Length;

    // The same edit on the string: a character past a line's end is its end.
    static string Apply(string text, long fromLine, int fromCh, long toLine, int toCh, string insert)
    {
        var lines = LinesOf(text);
        int Offset(long line, int ch) => lines.Take((int)line).Sum(l => l.Length) + Math.Min(ch, ContentLength(lines[line]));
        int a = Offset(fromLine, fromCh), b = Math.Max(a, Offset(toLine, toCh));
        return text[..a] + insert + text[b..];
    }

    static void Same(LargeDoc doc, string text, Random random)
    {
        var lines = LinesOf(text);
        Assert.Equal(text, doc.Text());
        Assert.Equal(lines.Length, doc.Lines);
        for (var k = 0; k < 5; k++)
        {
            var first = random.Next(lines.Length);
            var count = random.Next(1, 40);
            var (got, at, n, cut, more) = doc.ReadLines(first, count);
            var want = lines.Skip(first).Take(count).ToArray();
            Assert.Equal(first, at);
            Assert.Equal(want.Length, n);
            Assert.Equal(string.Concat(want), got);
            Assert.False(cut);
            Assert.Equal(first + n < lines.Length, more);
        }
    }

    // A random edit within the text: a range (often empty: typing), text with line ends of the given kind.
    static (long, int, long, int, string) RandomEdit(string text, Random random, string end)
    {
        var lines = LinesOf(text);
        long fromLine = random.Next(lines.Length), toLine = fromLine;
        int fromCh = random.Next(ContentLength(lines[fromLine]) + 2), toCh = fromCh;
        switch (random.Next(4))
        {
            case 0: toCh = fromCh + random.Next(5); break;   // a few characters
            case 1:   // over lines
                toLine = Math.Min(lines.Length - 1, fromLine + random.Next(1, 30));
                toCh = random.Next(ContentLength(lines[toLine]) + 1);
                break;
        }
        string[] pieces = ["x", "\u00e9", "\u20ac", "word ", end, "a" + end + "b", "\ud83d\ude00"];
        var insert = random.Next(5) == 0 ? "" : string.Concat(Enumerable.Range(0, random.Next(1, 4)).Select(_ => pieces[random.Next(pieces.Length)]));
        return (fromLine, fromCh, toLine, toCh, insert);
    }

    static string Lines(int n, string[] ends) =>
        string.Concat(Enumerable.Range(0, n).Select(i => $"line {i} \u00e9{new string('x', i % 23)}{ends[i % ends.Length]}")) + "tail";

    public static TheoryData<string, string> Kinds => new()
    {
        { TextFile.Utf8, "\n" },
        { TextFile.Utf8, "\r\n" },
        { TextFile.Utf8Bom, "\r\n" },
        { TextFile.Utf16Le, "\n" },
        { TextFile.Utf16Be, "\r\n" },
        { TextFile.Ansi, "\r" },
    };

    static byte[] Encode(string text, string encoding) => encoding == TextFile.Ansi
        ? Encoding.Latin1.GetBytes(text)
        : TextFile.Encode(text, encoding, "test");

    [Theory]
    [MemberData(nameof(Kinds))]
    public void RandomEditsUndoAndRedoMatchTheSameEditsOnTheText(string encoding, string end)
    {
        var random = new Random(51);
        // ANSI: only characters it has; mixed line ends where the kind allows (LF with CR LF).
        var text = Lines(2600, end == "\r" ? ["\r"] : [end, "\n", "\r\n"]);
        using var doc = DocOf(Encode(text, encoding));
        Assert.Equal(encoding, doc.File.Encoding);
        var texts = new List<string> { text };
        for (var i = 0; i < 150; i++)
        {
            var (fl, fc, tl, tc, insert) = RandomEdit(text, random, end);
            if (encoding == TextFile.Ansi) insert = Regex.Replace(insert, @"[^\x00-\xff]", "?");
            text = Apply(text, fl, fc, tl, tc, insert);
            doc.Edit(fl, fc, tl, tc, insert);
            texts.Add(text);
            if (i % 10 == 0) Same(doc, text, random);
        }
        Same(doc, text, random);
        Assert.True(doc.Changed);
        // Undo back to the file, checking each text on the way; redo forward again.
        for (var i = texts.Count - 2; i >= 0; i--)
        {
            Assert.NotNull(doc.Undo());
            if (i % 15 == 0) Same(doc, texts[i], random);
        }
        Assert.Null(doc.Undo());
        Same(doc, texts[0], random);
        Assert.False(doc.Changed);
        for (var i = 1; i < texts.Count; i++)
        {
            Assert.NotNull(doc.Redo());
            if (i % 15 == 0) Same(doc, texts[i], random);
        }
        Assert.Null(doc.Redo());
        Same(doc, texts[^1], random);
    }

    [Fact]
    public void TypingJoinedIsOneUndoStepAndKeepsThePiecesFew()
    {
        var text = Lines(3000, ["\n"]);
        using var doc = DocOf(Encoding.UTF8.GetBytes(text));
        var (line, ch) = (1500L, 3);
        foreach (var c in "hello world")
        {
            (line, ch) = doc.Edit(line, ch, line, ch, c.ToString(), join: ch != 3);
        }
        var lines = LinesOf(text);
        lines[1500] = lines[1500][..3] + "hello world" + lines[1500][3..];
        Assert.Equal(string.Concat(lines), doc.Text());
        Assert.Equal((1500L, 3 + 11), (line, ch));
        Assert.True(doc.PieceCount <= 5, $"{doc.PieceCount} pieces");   // the file before, the line in three, the file after
        Assert.Equal((1500L, 3), doc.Undo());
        Assert.Equal(text, doc.Text());
        Assert.Null(doc.Undo());
    }

    [Fact]
    public void AnEditAfterAnUndoDropsTheRedo()
    {
        var text = Lines(1200, ["\r\n"]);
        using var doc = DocOf(Encoding.UTF8.GetBytes(text));
        doc.Edit(10, 0, 10, 0, "A");
        doc.Edit(20, 0, 20, 0, "B");
        doc.Undo();
        doc.Edit(30, 0, 30, 0, "C");
        Assert.False(doc.CanRedo);
        Assert.Equal(Apply(Apply(text, 10, 0, 10, 0, "A"), 30, 0, 30, 0, "C"), doc.Text());
        doc.Undo();
        doc.Undo();
        Assert.Equal(text, doc.Text());
        Assert.False(doc.Changed);
    }

    [Fact]
    public void EverythingDeletedAndTypedAgainInAnEmptyFile()
    {
        var text = Lines(2500, ["\n"]);
        using var doc = DocOf(Encoding.UTF8.GetBytes(text));
        var last = LinesOf(text).Length - 1;
        doc.Edit(0, 0, last, int.MaxValue, "");
        Assert.Equal("", doc.Text());
        Assert.Equal(1, doc.Lines);
        Assert.Equal(("", 0L, 1, false, false), doc.ReadLines(0, 10));
        doc.Edit(0, 0, 0, 0, "new\nlines");
        Assert.Equal("new\nlines", doc.Text());
        doc.Undo();
        doc.Undo();
        Assert.Equal(text, doc.Text());

        using var empty = DocOf([]);
        empty.Edit(0, 0, 0, 0, "a\nb");
        Assert.Equal("a\nb", empty.Text());
        Assert.Equal(2, empty.Lines);
    }

    [Fact]
    public void ManyEditsSpreadOverTheFileStayRight()
    {
        // More pieces than one block holds: the list splits its blocks.
        var text = Lines(4000, ["\n"]);
        using var doc = DocOf(Encoding.UTF8.GetBytes(text));
        var random = new Random(7);
        var lines = LinesOf(text);
        for (var i = 0; i < 1500; i++)
        {
            var line = random.Next(3900);
            lines[line] = lines[line][..2] + "#" + lines[line][2..];   // every line has more than 2 characters
            doc.Edit(line, 2, line, 2, "#");
        }
        Assert.True(doc.PieceCount > 512, $"{doc.PieceCount} pieces");
        Same(doc, string.Concat(lines), random);
    }

    [Fact]
    public void ALineLongerThanAWindowIsCutAfterAnEditToo()
    {
        var text = "a\n" + new string('b', LargeText.MaxWindowBytes + 100) + "\nc";
        using var doc = DocOf(Encoding.ASCII.GetBytes(text));
        doc.Edit(1, 0, 1, 0, "X");
        var (got, _, n, cut, more) = doc.ReadLines(1, 2);
        Assert.True(cut);
        Assert.True(more);
        Assert.Equal(1, n);
        Assert.Equal(LargeText.MaxWindowBytes, got.Length);
        Assert.StartsWith("Xbbb", got);
        var (all, _, two, _, _) = doc.ReadLines(0, 3);
        Assert.Equal(1, two);   // the long line does not fit after the first: the window ends before it
        Assert.Equal("a\n", all);
        Assert.Equal("c", doc.ReadLines(2, 5).Text);
    }

    [Fact]
    public void EditingWaitsForTheLineIndex()
    {
        var path = Path.Combine(dir, "unindexed.txt");
        File.WriteAllText(path, "a\nb\n");
        using var doc = new LargeDoc(LargeText.Open(path));
        Assert.Throws<InvalidOperationException>(() => doc.Edit(0, 0, 0, 0, "x"));
    }

    [Fact]
    public async Task RunKeepsTheOrderTheCallsCameIn()
    {
        var text = Lines(1000, ["\n"]);
        using var doc = DocOf(Encoding.UTF8.GetBytes(text));
        var tasks = Enumerable.Range(0, 50).Select(i => doc.Run(() => doc.Edit(0, i, 0, i, ((char)('A' + i % 26)).ToString()))).ToList();
        await Task.WhenAll(tasks);
        var typed = string.Concat(Enumerable.Range(0, 50).Select(i => (char)('A' + i % 26)));
        Assert.StartsWith(typed + "line 0 ", doc.Text());
    }
}
