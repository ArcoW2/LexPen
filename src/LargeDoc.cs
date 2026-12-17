using System.Text;

namespace LexPen;

/// <summary>
/// A large file as an editable document (docs/plans/51-PLAN-large-files.md, step 3): a piece table over the file
/// (<see cref="LargeText"/>) and an add buffer, with undo and redo.
///
/// The file is cut only at line starts, so its line index finds every line of it. A line of the file that is edited
/// is first copied into the add buffer as text (once), and edited there; the add buffer's pieces can be cut anywhere.
/// So no character offset ever has to be turned into a byte offset of the file. The table is made at the first edit,
/// once the line index is done; until then a read goes to the file as it is.
///
/// Positions are lines and characters, as in the editor: a line ends at LF, CR or CR LF. A line end is counted in the
/// piece it is in; a CR at the end of one piece and an LF at the start of the next count as two (the editor would see
/// one). That only happens in a file with lone CRs as line ends next to LFs, and is left as it is.
///
/// Not thread-safe on its own: every call goes through <see cref="Run{T}"/>, which runs them one at a time in the
/// order they came in.
/// </summary>
sealed class LargeDoc : IDisposable
{
    public LargeText File { get; }

    readonly AddBuffer added = new();
    PieceList? pieces;   // null: not edited yet, the file as it is
    readonly List<List<Step>> undo = [], redo = [];
    readonly object gate = new();
    Task queue = Task.CompletedTask;
    // The text's version: one per undo step (states[k]: after k + 1 steps), so undo and redo come back to the same
    // number and Changed is false again at the version last saved. 0: the file as it is.
    readonly List<int> states = [];
    int state, lastState;

    public LargeDoc(LargeText file) => File = file;

    /// <summary>The text differs from the file (saving, which makes the saved version this one, is step 7).</summary>
    public bool Changed => state != 0;

    /// <summary>The lines: as the line index has them until the first edit.</summary>
    public long Lines => pieces is null ? File.Lines : 1 + pieces.Lines;

    public bool CanUndo => undo.Count > 0;
    public bool CanRedo => redo.Count > 0;

    /// <summary>Runs `work` after everything given before it, off the calling thread.</summary>
    public Task<T> Run<T>(Func<T> work)
    {
        lock (gate)
        {
            var next = queue.ContinueWith(_ => work(), CancellationToken.None, TaskContinuationOptions.None, TaskScheduler.Default);
            queue = next;
            return next;
        }
    }

    // ---------- Pieces ----------

    // Original: Start and Length in bytes of the file, from one line start to another (or to the end of the file),
    // FirstLine the file's line at Start. Else Start and Length in characters of the add buffer, cut anywhere.
    // Lines: the line ends in it.
    internal readonly record struct Piece(bool Original, long Start, long Length, long Lines, long FirstLine)
    {
        public long End => Start + Length;
    }

    // An edit as the pieces it replaced: at Index, Old taken out and New put in. Undo puts Old back.
    sealed record Step(int Index, Piece[] Old, Piece[] New, long Line, int Ch, long EndLine, int EndCh);

    void Build()
    {
        if (pieces is not null) return;
        if (!File.Done) throw new InvalidOperationException("The lines of the file are still being counted; it can be edited once that is done.");
        pieces = new PieceList();
        var start = File.LineStart(0);
        if (File.Size > start) pieces.Replace(0, 0, [new Piece(true, start, File.Size - start, File.Lines - 1, 0)]);
    }

    Piece AddPiece(long start, long length) => new(false, start, length, BreaksIn(start, length), 0);

    // The line ends in the add buffer's characters [start, start + length).
    long BreaksIn(long start, long length)
    {
        long n = 0;
        for (long i = start, end = start + length; i < end; i++)
        {
            var c = added[i];
            if (c == '\n') n++;
            else if (c == '\r' && (i + 1 >= end || added[i + 1] != '\n')) n++;
        }
        return n;
    }

    // Where `line` (0-based, below Lines) starts: the piece and the offset in it (bytes or characters), and for a
    // piece of the file the file's line there. At the end of a piece that is not the last: the start of the next.
    (int Index, long Offset, long FileLine) Locate(long line)
    {
        var p = pieces!;
        if (line == 0 || p.Count == 0) return (0, 0, p.Count > 0 ? p[0].FirstLine : 0);
        var (index, before) = p.FindBreak(line);
        var piece = p[index];
        var k = line - before;   // the k-th line end in this piece; the line starts after it
        long offset;
        if (piece.Original) offset = File.LineStart(piece.FirstLine + k) - piece.Start;
        else
        {
            offset = -1;
            for (long i = piece.Start, end = piece.End; i < end && offset < 0; i++)
            {
                var c = added[i];
                if (c == '\r' && i + 1 < end && added[i + 1] == '\n') continue;
                if ((c == '\n' || c == '\r') && --k == 0) offset = i + 1 - piece.Start;
            }
        }
        if (offset == piece.Length && index + 1 < p.Count) return (index + 1, 0, p[index + 1].FirstLine);
        return (index, offset, piece.Original ? piece.FirstLine + (line - before) : 0);
    }

    // The part of a piece from `from` to `to` (in its units); a piece of the file only from line start to line start,
    // its file's lines there given.
    Piece Part(Piece piece, long from, long to, long fileLineFrom, long fileLineTo)
    {
        if (from == 0 && to == piece.Length) return piece;
        if (!piece.Original) return AddPiece(piece.Start + from, to - from);
        return new Piece(true, piece.Start + from, to - from, fileLineTo - fileLineFrom, fileLineFrom);
    }

    // The pieces of one whole line (its line end included), as pieces of the add buffer: a line of the file is copied
    // there first. Also where the line starts and where the next one starts.
    (List<Piece> Parts, (int Index, long Offset, long FileLine) From, (int Index, long Offset, long FileLine) To) LineParts(long line)
    {
        var p = pieces!;
        var from = Locate(line);
        var to = line + 1 < Lines ? Locate(line + 1) : (p.Count - 1, p.Count > 0 ? p[p.Count - 1].Length : 0, 0);
        var parts = new List<Piece>();
        for (var i = from.Index; i <= to.Index && i < p.Count; i++)
        {
            var piece = p[i];
            long a = i == from.Index ? from.Offset : 0, b = i == to.Index ? to.Offset : piece.Length;
            if (b <= a) continue;
            if (piece.Original)
            {
                var text = File.ReadText(piece.Start + a, piece.Start + b);
                var start = added.Length;
                added.Append(text);
                parts.Add(AddPiece(start, text.Length));
            }
            else parts.Add(AddPiece(piece.Start + a, b - a));
        }
        return (parts, from, to);
    }

    // The first `chars` characters of add-buffer pieces, and the rest.
    static (List<Piece> Head, List<Piece> Tail) SplitAt(List<Piece> parts, long chars, Func<long, long, Piece> make)
    {
        var head = new List<Piece>();
        var tail = new List<Piece>();
        foreach (var piece in parts)
        {
            if (chars >= piece.Length) { head.Add(piece); chars -= piece.Length; }
            else if (chars > 0) { head.Add(make(piece.Start, chars)); tail.Add(make(piece.Start + chars, piece.Length - chars)); chars = 0; }
            else tail.Add(piece);
        }
        return (head, tail);
    }

    // The characters of a line before its line end.
    long ContentLength(List<Piece> parts)
    {
        var n = parts.Sum(p => p.Length);
        if (n > 0 && CharAt(parts, n - 1) == '\n') { n--; if (n > 0 && CharAt(parts, n - 1) == '\r') n--; }
        else if (n > 0 && CharAt(parts, n - 1) == '\r') n--;
        return n;
    }

    // The character at `index` in add-buffer pieces.
    char CharAt(List<Piece> parts, long index)
    {
        foreach (var piece in parts)
        {
            if (index < piece.Length) return added[piece.Start + index];
            index -= piece.Length;
        }
        return '\0';
    }

    // Pieces next to each other that continue one another become one.
    static List<Piece> Joined(List<Piece> list)
    {
        var result = new List<Piece>();
        foreach (var piece in list)
        {
            if (piece.Length == 0) continue;
            if (result.Count > 0 && result[^1] is var last && last.Original == piece.Original && last.End == piece.Start)
                result[^1] = last with { Length = last.Length + piece.Length, Lines = last.Lines + piece.Lines };
            else result.Add(piece);
        }
        return result;
    }

    // ---------- Edits ----------

    /// <summary>
    /// Replaces the text from (<paramref name="fromLine"/>, <paramref name="fromCh"/>) to (<paramref name="toLine"/>,
    /// <paramref name="toCh"/>) by <paramref name="text"/> (its line ends as they are to be in the file). A character
    /// past a line's end is its end. <paramref name="join"/>: one undo step with the edit before (typing).
    /// Gives where the new text ends.
    /// </summary>
    public (long Line, int Ch) Edit(long fromLine, int fromCh, long toLine, int toCh, string text, bool join = false)
    {
        Build();
        var p = pieces!;
        if (fromLine < 0 || toLine >= Lines || (toLine, toCh).CompareTo((fromLine, fromCh)) < 0)
            throw new ArgumentOutOfRangeException(nameof(fromLine), "Not a range in the text.");
        var first = LineParts(fromLine);
        var last = toLine == fromLine ? first : LineParts(toLine);
        var fromAt = Math.Min(fromCh, ContentLength(first.Parts));
        var toAt = Math.Min(toCh, ContentLength(last.Parts));
        if (fromLine == toLine) toAt = Math.Max(toAt, fromAt);
        var head = SplitAt(first.Parts, fromAt, AddPiece).Head;
        var tail = SplitAt(last.Parts, toAt, AddPiece).Tail;

        // The pieces replaced: from the one where fromLine starts to the one where toLine ends; what is around the
        // two lines in those pieces stays.
        int a = first.From.Index, b = Math.Min(last.To.Index, p.Count - 1);
        var news = new List<Piece>();
        if (p.Count > 0)
        {
            var pa = p[a];
            news.Add(Part(pa, 0, first.From.Offset, pa.FirstLine, first.From.FileLine));
        }
        news.AddRange(head);
        if (text.Length > 0)
        {
            var start = added.Length;
            added.Append(text);
            news.Add(AddPiece(start, text.Length));
        }
        news.AddRange(tail);
        if (p.Count > 0)
        {
            var pb = p[b];
            if (last.To.Offset < pb.Length)
                news.Add(Part(pb, last.To.Offset, pb.Length, last.To.FileLine, pb.FirstLine + pb.Lines));
        }
        var old = p.Count > 0 ? p.Range(a, b - a + 1) : [];
        var fresh = Joined(news).ToArray();
        p.Replace(a, old.Length, fresh);

        var breaks = 0L;
        var lastBreak = -1;
        for (var i = 0; i < text.Length; i++)
        {
            if (text[i] == '\r' && i + 1 < text.Length && text[i + 1] == '\n') continue;
            if (text[i] is '\n' or '\r') { breaks++; lastBreak = i; }
        }
        var end = (Line: fromLine + breaks, Ch: breaks == 0 ? (int)fromAt + text.Length : text.Length - lastBreak - 1);
        var step = new Step(a, old, fresh, fromLine, (int)fromAt, end.Line, end.Ch);
        if (join && undo.Count > 0 && redo.Count == 0) undo[^1].Add(step);
        else
        {
            states.RemoveRange(undo.Count, states.Count - undo.Count);   // the steps undone are gone
            undo.Add([step]);
            states.Add(0);
        }
        redo.Clear();
        state = states[^1] = ++lastState;
        return end;
    }

    /// <summary>Takes back the last undo step; where it started (to put the cursor), or null when there is none.</summary>
    public (long Line, int Ch)? Undo()
    {
        if (undo.Count == 0) return null;
        var group = undo[^1];
        undo.RemoveAt(undo.Count - 1);
        for (var i = group.Count - 1; i >= 0; i--) pieces!.Replace(group[i].Index, group[i].New.Length, group[i].Old);
        redo.Add(group);
        state = undo.Count > 0 ? states[undo.Count - 1] : 0;
        return (group[0].Line, group[0].Ch);
    }

    /// <summary>Does the last undone step again; where it ended, or null when there is none.</summary>
    public (long Line, int Ch)? Redo()
    {
        if (redo.Count == 0) return null;
        var group = redo[^1];
        redo.RemoveAt(redo.Count - 1);
        foreach (var step in group) pieces!.Replace(step.Index, step.Old.Length, step.New);
        undo.Add(group);
        state = states[undo.Count - 1];
        return (group[^1].EndLine, group[^1].EndCh);
    }

    // ---------- Reading ----------

    /// <summary>As <see cref="LargeText.ReadLines"/>, of the text as edited.</summary>
    public (string Text, long First, int Count, bool Cut, bool More) ReadLines(long first, int count)
    {
        if (pieces is null) return File.ReadLines(first, count);
        var p = pieces;
        var lines = Lines;
        if (first >= lines || count <= 0) return ("", first, 0, false, false);
        var budget = LargeText.MaxWindowBytes;
        var sb = new StringBuilder();
        var (index, offset, fileLine) = Locate(first);
        long breaks = 0;
        var lineStart = 0;   // where the line being read starts in sb
        var more = true;
        for (var i = index; i < p.Count && breaks < count; i++, offset = 0)
        {
            var piece = p[i];
            if (piece.Original)
            {
                // Whole lines of the file, read from where they start (no line start looked for); the file's line at
                // `offset`.
                var line = offset == 0 ? piece.FirstLine : fileLine;
                var available = piece.FirstLine + piece.Lines - line + (piece.End == File.Size ? 1 : 0);
                var want = (int)Math.Min(count - breaks, available);
                var r = File.ReadLinesAt(piece.Start + offset, want, Math.Max(1, budget - sb.Length));
                if (r.Cut && breaks > 0) goto full;
                sb.Append(r.Text);
                if (r.Cut) return (sb.ToString(), first, 1, true, true);
                var got = r.More ? r.Count : r.Count - 1;   // at the end of the file the last line has no line end
                breaks += got;
                lineStart = sb.Length;
                if (got < want && r.More) goto full;   // stopped by the limit
                continue;
            }
            for (var at = piece.Start + offset; at < piece.End && breaks < count; at++)
            {
                var c = added[at];
                sb.Append(c);
                if (c == '\r' && at + 1 < piece.End && added[at + 1] == '\n') continue;
                if (c is '\n' or '\r')
                {
                    breaks++;
                    lineStart = sb.Length;
                }
                else if (sb.Length > budget)
                {
                    // Over the limit within a line: the window ends before it; a first line that long is cut.
                    if (breaks > 0) { sb.Length = lineStart; goto full; }
                    var cut = budget;
                    if (char.IsHighSurrogate(sb[cut - 1])) cut--;
                    sb.Length = cut;
                    return (sb.ToString(), first, 1, true, true);
                }
            }
        }
        // The end of the text: its last line (no line end; empty after a final one).
        if (breaks < count)
        {
            breaks++;
            more = false;
        }
        else more = first + breaks < lines;
        return (sb.ToString(), first, (int)breaks, false, more);
    full:
        return (sb.ToString(), first, (int)breaks, false, true);
    }

    /// <summary>The whole text (tests, and small files).</summary>
    internal string Text()
    {
        var sb = new StringBuilder();
        for (long line = 0; line < Lines;)
        {
            var r = ReadLines(line, int.MaxValue);
            sb.Append(r.Text);
            if (r.Count == 0) break;
            line += r.Count;
        }
        return sb.ToString();
    }

    internal int PieceCount => pieces?.Count ?? 1;

    public void Dispose() => File.Dispose();

    // ---------- The add buffer ----------

    // The text typed, pasted and copied from the file, only ever added to (undo needs the old pieces to stay readable).
    // In blocks of a fixed size, so a character is found at once at any length.
    sealed class AddBuffer
    {
        const int Shift = 16, Size = 1 << Shift;
        readonly List<char[]> blocks = [];
        public long Length { get; private set; }

        public char this[long index] => blocks[(int)(index >> Shift)][index & (Size - 1)];

        public void Append(string text)
        {
            var from = 0;
            while (from < text.Length)
            {
                var at = (int)(Length & (Size - 1));
                if (at == 0) blocks.Add(new char[Size]);
                var n = Math.Min(Size - at, text.Length - from);
                text.CopyTo(from, blocks[^1], at, n);
                from += n;
                Length += n;
            }
        }
    }

    // ---------- The list of pieces ----------

    // The pieces in blocks of a few hundred, each with its count of line ends: finding the piece of a line goes by
    // block, then within one; an edit changes one block (or a few). Blocks are split when they grow and dropped when
    // empty.
    sealed class PieceList
    {
        const int Max = 512;
        readonly List<List<Piece>> blocks = [];
        readonly List<long> blockLines = [];

        public int Count { get; private set; }
        public long Lines { get; private set; }

        public Piece this[int index]
        {
            get
            {
                var (b, i) = Find(index);
                return blocks[b][i];
            }
        }

        (int Block, int Index) Find(int index)
        {
            for (var b = 0; b < blocks.Count; b++)
            {
                if (index < blocks[b].Count) return (b, index);
                index -= blocks[b].Count;
            }
            return (blocks.Count, 0);
        }

        // The piece that holds the `line`-th line end (1-based), and the line ends before it.
        public (int Index, long Before) FindBreak(long line)
        {
            long before = 0;
            var index = 0;
            for (var b = 0; b < blocks.Count; b++)
            {
                if (before + blockLines[b] < line) { before += blockLines[b]; index += blocks[b].Count; continue; }
                foreach (var piece in blocks[b])
                {
                    if (before + piece.Lines >= line) return (index, before);
                    before += piece.Lines;
                    index++;
                }
            }
            return (Count - 1, before);
        }

        public Piece[] Range(int index, int count)
        {
            var result = new Piece[count];
            for (var k = 0; k < count; k++) result[k] = this[index + k];
            return result;
        }

        public void Replace(int index, int remove, IReadOnlyList<Piece> insert)
        {
            var (b, i) = Find(index);
            // Out first, across blocks.
            for (var left = remove; left > 0;)
            {
                var block = blocks[b];
                var n = Math.Min(left, block.Count - i);
                for (var k = i; k < i + n; k++) { blockLines[b] -= block[k].Lines; Lines -= block[k].Lines; }
                block.RemoveRange(i, n);
                Count -= n;
                left -= n;
                if (left > 0) { b++; i = 0; }
            }
            if (insert.Count > 0)
            {
                if (b == blocks.Count) { blocks.Add([]); blockLines.Add(0); }
                blocks[b].InsertRange(i, insert);
                foreach (var piece in insert) { blockLines[b] += piece.Lines; Lines += piece.Lines; }
                Count += insert.Count;
                while (blocks[b].Count > Max)
                {
                    var half = blocks[b].Count / 2;
                    var rest = blocks[b].GetRange(half, blocks[b].Count - half);
                    blocks[b].RemoveRange(half, rest.Count);
                    var restLines = rest.Sum(x => x.Lines);
                    blockLines[b] -= restLines;
                    blocks.Insert(b + 1, rest);
                    blockLines.Insert(b + 1, restLines);
                }
            }
            for (var k = blocks.Count - 1; k >= 0; k--)
                if (blocks[k].Count == 0) { blocks.RemoveAt(k); blockLines.RemoveAt(k); }
        }
    }
}
