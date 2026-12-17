# Plan: large-file mode, a file of any size opened and edited without blocking

Status: draft 2026-12-08, revised 2026-12-09 (three times); in progress on the branch `plan-51`: step 1 measured
and the whole-text work at open and on a tab switch cut back (3.1, 3.4a); the status bar's progress built for
reading and saving. Step 2 built 2026-12-11 (3.11): a large file scrolls read-only in a window of lines, behind the
switch LEXPEN_LARGE_MB. Step 3 built 2026-12-11: the host's piece table, edits, undo and redo (the page does not send
edits yet: step 4). The number in the file name is the priority; rename to reorder.

## 1. What this is about

A file should never be too large to open. Today LexPen reads a text file whole, decodes it into one string and
sends that string to the page, where CodeMirror 5 holds it all. That puts a ceiling on the size: the host's memory
for the bytes and the string, the WebView2 message that carries it, and the page's memory and layout for the
CodeMirror document. A .NET string also stops at about 1 G characters. The quick fix (setting openMaxSize, 10 MB:
a larger file asks first whether to read it) only moves the question to you; it does not lift the ceiling.

Below that ceiling LexPen also blocks: opening a large file, and even selecting its tab, leaves the window without
response for a noticeable time: 1.4 to 3.1 s with a 25 MB file, most of it for its very long lines (3.1).

The goal: open, scroll, edit, find, replace and save a file of any size (a log of several GB), as UltraEdit does,
with the editing behaving as in any other tab: typing, selections, column mode, undo, cut / copy / paste, save, full
colouring. And at all times a responsive window: no operation on a large file blocks it.

## 2. The solution, in brief

LexPen itself decides when a file is large, by its size; above that it opens in large-file mode, without a
question and without a setting. The host keeps the document: the file on disk stays the source, edits go into a
piece table over it, and a line index and the colouring state are built in the background. The page's editor holds
only a window of lines around the view, swapped as you scroll, with a scroll bar for the whole file; every edit in
the window is sent to the host. Find, replace and save run in the background, streaming. Every operation whose time
grows with the file runs off the UI thread and in steps, with its progress in the status bar; the window keeps
taking input meanwhile. A very long line, in any file, is shown in the same way across: only the part of it in
view is in the page. Features that need the whole text in the page are off in this mode, and the tab says so.

## 3. Details

### 3.1 Never blocking (a must)

- **The rule**: no work whose time grows with the file runs in one piece on the UI thread of the host or on the
  page's main thread. In the host it runs in a task; in the page in a Web Worker, or in slices that yield (as the
  definitions index does now: a slice of about 30 ms, then a yield).
- **Status bar**: while such work runs, the status bar says what (Reading..., Indexing lines..., Colouring...,
  Finding..., Saving...) and how far (percent of the file). Several at once: the oldest first, with "+n". It never
  blocks and never asks. Shown only once the work has run 300 ms, so a small file does not flash in the bar.
  Built for reading and saving (step 1): "Reading name..." / "Saving name..." for every read and save through the
  host. The host reads in 4 MB pieces and reports the percent of the bytes read. Once all the bytes are in, the bar
  drops the percent: what follows (decoding, the answer turned into JSON and taken in by the page) reports no
  progress. From the disk cache a 150 MB file's bytes are in after 96 ms (measured 2026-12-10), so the percent
  shows only on a slow disk or share. Saving shows no percent yet: the host encodes and writes the file in one go.
- **What you can do meanwhile**: scroll, type, switch tabs, close the tab. Work for a tab that is closed is
  cancelled. Work whose result an edit makes stale (colouring, find all after the edit point) starts again from
  the edit.
- **First measure, then fix**: what blocks in normal mode is fixed there too, not only in large-file mode.
  Measured 2026-12-09 (Release build, a throwaway data folder, driven over the WebView2 debug port; a 10 ms
  heartbeat in the page records every gap over 50 ms, the CDP profiler gives the self time per function):

  | File (about 25 MB) | Open: longest block | Back to its tab: longest block | Where the time goes |
  |---|---|---|---|
  | The capture log, 3094 lines up to 168,889 characters, wrap on | 1717 ms (3 blocks, 3296 ms in all) | 1386 ms, 1680 ms | CodeMirror's layout: updateHeightsInViewport, updateGutterSpace (about 1.3 to 1.5 s); at open also the bracket analysis (rfTokenize, rfSimulate, formatPairs: about 0.5 s) and readEol (130 ms) |
  | The same, wrap off | [not measured] | 3094 ms, 2671 ms | The same layout functions, more (unwrapped lines are wider) |
  | 240,000 short lines (105 characters), wrap on | 830 ms | 519 ms, 500 ms | Layout (updateHeightsInViewport, updateGutterSpace), linesOf (gutter.js), getValue |

  The host's read itself (1388 ms) runs off the UI thread; the page blocks only to take the message in (225 ms).
  So the page's own work is the problem, in two parts: the bracket analysis and other whole-text work at open, and
  CodeMirror laying out the lines in view on every switch to the tab. Long lines make the second about three
  times (wrapped) to six times (unwrapped) worse than short ones at the same size, so very long lines are a cause
  of their own, not only the size: 3.4a.

  After the window across long lines (3.4a), measured 2026-12-10 the same way (the capture log, wrap on): opening
  it still blocked 632 ms in one piece, and every tab switch, to it or away from it, 150 to 170 ms. The open:
  readEol counting line ends character by character (96 ms); showActive setting the editor's options one by one,
  each followed by a layout of the view (the style worked out again 34 times, about 130 ms); the change markers
  diffing the whole text against itself while it was unchanged; the highlights window reading the whole text with
  no highlights in it. Fixed: line ends counted with indexOf, the editor's set-up in one CodeMirror operation, no
  diff and no text read when there is nothing to find. Now, over three runs: open 273 to 332 ms longest block,
  tab switches 0 to 66 ms. Of what remains at open, the page taking in the 25 MB message is 150 to 208 ms (the
  host's read alone, without any page work), which only the window of lines (3.4) removes; the rest [not yet
  broken down].

  Found while building the status bar (2026-12-10): a file of about 300 MB crashed LexPen. The host read it, but
  turning the answer into JSON failed (System.Text.Json refuses a string value that large) outside the request's
  error handling. Fixed: that failure is now the request's error ("name is too large to open: ..."), and LexPen
  keeps running. Opening such a file is step 2. Also fixed: after LexPen saved an open file, the watcher for open
  files reported it as changed (it never checked for LexPen's own writes) and the page read the whole file again.
  Now the host drops a change event while its own save writes the file, and after it while the file holds exactly
  the bytes that save wrote (same length, same SHA-256). Not by time (another program's write just after a save
  must count) and not by the last-write time, which after File.Replace reads back as the previous save's for a
  moment. Measured on the 25 MB file, five runs: no read after three saves; an append by another program after a
  save read once and shown.
- **Test of the rule**: a keystroke typed while the operation runs is shown within a short time; [not yet
  chosen] the limit (to be set from the measurements, not guessed).

### 3.2 When large-file mode is used

- By size, a threshold that LexPen sets from measurements (the size above which opening whole or a tab switch would
  block noticeably): [not yet measured]. Not a setting.
- Above it the file opens in large-file mode at once, no question. The quick fix's setting openMaxSize and its
  question are removed when this mode is built.
- Large-file mode is per tab and shows in the tab and the status bar ("Large file").

### 3.3 The document in the host

- **The original**: the file, opened for reading (shared, so another program can still write it and LexPen can
  rename it at a save) and kept open for the life of the tab.
- **Piece table**: a list of pieces, each a range in a source: the original (or its copy, from the first edit:
  3.8), an earlier original kept after a save (3.7), or the add buffer (the text typed, pasted, replaced). An edit
  splits a piece and inserts or drops pieces. The pieces are kept in blocks of up to 512, each block with its count
  of line ends, so finding the piece of a line goes by block, then within one block, and an edit changes one block
  or a few.
- **Lines and characters, not bytes**: the page works in lines and characters, the file in bytes. A piece of the
  original is cut only at line starts, so it is always whole lines and the line index (below) finds any line in it
  by its byte offset. A line of the original that is edited is first copied into the add buffer as text (once:
  the next edit of it finds it there), and edited there; the add buffer holds characters, so its pieces are cut
  anywhere. So no character offset in a line ever has to be turned into a byte offset in the file, in any encoding.
  The price: the first edit of a very long line copies that whole line into memory.
- **Line index**: a background scan of the original records the byte offset of every Nth line start (a checkpoint),
  not every line, so its memory stays small; a line between checkpoints is found by scanning from the one before.
  Until the scan is done, the line count shows as "at least n" and the scroll bar grows; going to the end works at
  once (the last window is read from the end of the file).
- **Encoding and line ends**: detected from the start of the file as today (TextFile). A window is decoded on its
  own, cut on a line boundary, so a UTF-8 sequence or a CRLF is never split. Mixed line ends are kept as they are.
- **Undo / redo**: in the host, as a list of piece-table changes (each one cheap: it records the pieces replaced).
  Ctrl+Z in the page asks the host, which sends the changed window back. Grouping of typing into one undo step as
  the editor does now: the page says when an edit joins the one before. The history is kept across saves (3.7).
- **Editing waits for the line index**: the piece table needs the line count of the original, so an edit before the
  index is done is refused (the page will say so and stay read-only until then).
- **One request at a time**: every read and edit of a document runs in one queue in the host, in the order the page
  sent them, off the UI thread.

### 3.4 The page: a window of lines

- The tab's CodeMirror document holds a window: a number of lines before and after the view ([not yet measured]
  how many keeps scrolling smooth). Scrolling near its edge asks the host for the next lines and swaps the window
  in place, the cursor and selections moved along; CodeMirror's own undo is not used in this mode. The request is
  answered asynchronously: until the lines arrive the scroll goes on over placeholder lines, never a wait.
- **Scroll bar**: the editor's own bar covers only the window, so a separate bar stands for the whole file (by
  line, from the line index; by bytes while the index is still being built). The overview ruler's marks are drawn
  against that bar.
- **Line numbers**: the window's first line number is its line in the file (CodeMirror's firstLineNumber), so the
  gutter shows real numbers.
- **Edits**: every change in the window (CodeMirror's change event: from, to, text) goes to the host as offset +
  removed length + inserted text, in order, numbered, so the host and the page never disagree. A paste or a column
  edit is one change or a batch of them.
- **Selections larger than the window** (Ctrl+A, Shift+Ctrl+End, a column block over many lines): kept as offsets
  in the host. Copying one reads it from the host in the background and puts it on the clipboard whole, without a
  question; deleting or typing over it is one host change.
- **Go to line, bookmarks, Position back**: by line number through the host; the window moves to it.

### 3.4a Very long lines: a window across the line

CodeMirror 5 puts a whole line in the page, and laying out a line of 168,889 characters is what blocks the most
(3.1), wrapped or not. A window of lines does not help: one line in view is still the whole line. So a line longer
than a limit is shown in pieces too, in every tab, normal mode and large-file mode alike.

- **How**: the parts of the line outside the window are hidden with CodeMirror's collapsed marks (markText with
  collapsed); the text itself stays as it is, so editing, find, selections, copy, undo and save see the whole
  line. In the page only the window of the line is laid out. Nothing shows that a part is hidden: each hidden part
  is replaced by an empty space of the size its text would take (wrapped: its rows; not wrapped: its width), so the
  line keeps its size, the scroll bars stay right and columns line up with the other lines.
- **The window moves with you**, before an empty part comes into view: scrolling (down through a wrapped line, or
  sideways), the cursor (Home, End, PgDn, Ctrl+Left / Right), a find match or a search result far along the line.
  Scrolled, what is on screen stays where it was. Typing in the window grows or shrinks it; the marks are placed
  again after the change.
- **Wrap**: on, the window is two screens of rows; off, four widths of the view.
- **The limit**: a line a quarter longer than the window, and at least 1000 characters (set by LexPen, not a
  setting). Measured with the 25 MB capture log: a switch to its tab 161-375 ms wrapped (was 1386-1680), 317-512 ms
  not wrapped (was 2671-3094); no empty part in view in 60 scroll steps either way.
- **Colouring** of such a line: as today (CodeMirror's maxHighlightLength, 10,000 characters, PLAN-long-lines.md),
  until 3.5 colours it in full.
- **Large-file mode**: the same for the lines of the window of lines (3.4); there a line can be longer than the
  page may hold at all, so the host sends only the window of the line, not the whole line.

### 3.5 Colouring: full, as in any tab

- The language's CodeMirror mode runs over the whole file in a Web Worker, in the background, line by line. Every
  Nth line it keeps a copy of the mode's state (CodeMirror modes have copyState), so the colouring of any line can
  start from the nearest kept state before it.
- The window is coloured from the kept state before its first line, so a comment or string opened above the window
  is coloured correctly. Until the scan has reached the window, the window is coloured from its own first line
  (may be wrong for a moment) and coloured again when the scan passes it.
- The worker gets the text from the host in chunks and does not keep it; it keeps only the states.
- An edit drops the kept states after the edit point; the scan goes on from the last state before it, in the
  background. Typing is never held up by it.
- Embedded languages (a SQL block in a markdown file) as the editor does now, through the same mode.

### 3.6 Find and replace

- Find next / previous: the host searches from the cursor in the piece table, in the background, in chunks with
  an overlap of 10 lines, so a match across a chunk boundary is found. A match longer than 10 lines (a regular
  expression with \n, (?s)) is not found; the find bar's hint says so in this mode.
- Find all / count / marks on the ruler: the host searches the whole file in the background and sends the matches
  in pieces, with a running count in the status bar; a cap as the pane find has now (5000+).
- Replace all: in the host, in the background, as one undo step (the pieces replaced in one go). The replace
  preview shows the first matches only.
- The Search panel's "Files in folder" still skips large files (FolderSearch.MaxFileSize); large files there is a
  separate question, not this plan.

### 3.7 Saving

- In the background. Written to a new file next to the original (name.ext.lexpen-tmp), the pieces streamed in
  order, encoded in the file's encoding; then the old file is renamed (to name.ext.bak with the backup setting, else
  to a hidden temporary name) and the new one takes its name, so the original is never half-written.
- **Undo kept after a save**: the old file stays open under its new name, so the pieces of the undo history that
  point into it still read; the document goes on as one piece over the new file. The hidden temporary file is
  deleted when the tab closes (and at the next start, if LexPen did not close normally).
- Typing during a save goes into the piece table as usual; the save writes the text as it was when the save
  started, and the tab stays changed when there were edits meanwhile.
- Trim trailing whitespace on save (trimTrailing): only on lines that were edited, not the whole file, in this mode.
- Elevated save (53-PLAN-elevated-save.md): the helper writes the same way, streamed.
- Free disk space: the save needs room for a second copy; checked first, with a clear message.

### 3.8 The file changed by another program

The same as for any file (diskChange in app.js), only done in the background:

- **Without unsaved edits**: the file is read again at once, without asking; a tab not in view gets the dot, and
  the banner when it comes into view. A change that only appended (a log being written: the file is longer, the
  bytes before the old end unchanged, checked on the last block before that end) just extends the document, the
  line index and colouring with it; any other change starts the document again over the new file.
- **With unsaved edits**: the bar "changed on disk" with Reload and Keep mine, as now. Keep mine keeps your text,
  and a save writes it over the changed file.
- **Removed**: the bar with Close and Save it again, as now. Keep as draft is not offered (drafts are not kept in
  this mode, 3.9), as for a file in Hex.
- **Your edits stay readable**: the pieces of unsaved edits point into the original's bytes, which another program
  may change. So at the first edit the host copies the original, in the background (the status bar shows it), into
  LexPen's temporary folder, and the pieces read from the copy from then on. A change that arrives before the copy
  is done: an append leaves the bytes the copy still needs unchanged, so nothing is lost; any other change at that
  moment cannot keep your edits, and the bar says so and offers Reload only. The copy is deleted when the tab
  closes (and at the next start, if LexPen did not close normally); it needs disk space for a second copy of the
  file, checked first.

### 3.9 What is off in large-file mode

Shown once in the tab's bar, so it is not a surprise:

- the preview (Markdown, CSV columns, code preview) and the outline;
- folding, indent guides over the whole file, bracket matching beyond the window;
- the change and git markers in the gutter (they diff the whole text);
- highlights (.lph), compare, sort lines, formatters, macros that work on the whole text;
- drafts: the text is not kept as a draft (the add buffer could be: not in this plan).

Each item is a candidate for a later step; the order is your call.

### 3.10 What does not work, and why

- **Raising the limit only (the quick fix)**: the whole text still travels to the page and lives there three times
  (host bytes, host string, page string plus CodeMirror's line tree). It moves the ceiling, it does not remove it,
  and the waits stay.
- **CodeMirror 5 holding the whole file**: its document is a tree of lines and copes with many lines, but the
  initial load, the memory and the message to the page grow with the file; [not yet measured] where it stops being
  usable.
- **Memory-mapping the whole file in the page**: the page has no file access; everything goes through WebView2
  messages, so the host has to own the file.
- **Colouring only the window from its first line**: wrong after a comment or string opened above the window;
  full colouring is required.
- **A read-only viewer**: rejected; editing as in any tab is the point.

### 3.11 Steps

1. Measure the waits of today (opening the 25 MB file, selecting its tab) and remove what blocks in normal mode:
   the window across very long lines (3.4a), the bracket analysis and other whole-text work at open off the main
   thread; the status bar's progress for background work.
2. Host: line index and windowed reading (scrolling a huge file, read-only for the moment, behind a switch).
   **Built 2026-12-11.** The switch: the environment variable LEXPEN_LARGE_MB, the size in MB above which a text
   file opens in large-file mode (unset: never); the read answers { large } and asks nothing. The host
   (LargeText.cs): the encoding from the start of the file (byte order mark, else UTF-8 when its first 1 MB is valid
   UTF-8, else ANSI); the line index in the background, a checkpoint every 1000 lines, its percent in the status bar
   ("Indexing lines of name..."); a window of lines read from the checkpoint before it, decoded on its own, at most
   3000 lines and 2 MB (a window ends after its last whole line; one line over 2 MB is cut, with a toast). The file is
   opened per read, not kept open for the tab (the open file of 3.3 comes with the piece table, step 3). The page
   (largefile.js) already does part of step 4: the tab's CodeMirror Doc holds the window, read-only, with the file's
   line numbers (firstLineNumber); scrolling within a quarter of the window (at most 500 lines) of its edge reads the
   window around the view and swaps it in, the view on the same line; the overview strip is the scroll bar of the
   whole file (drag, click); Ctrl+Home / Ctrl+End and Go to line go through the file. Off for such a tab, for now: the
   preview, Hex, the outline, bookmarks, highlights, git markers, changes on disk (3.8), find beyond the window.
   Until the index is done, Ctrl+End goes to the last line counted so far, not yet to the end (3.3).
   Measured 2026-12-11 (Release, the test copy over the debug port, a 10 ms heartbeat; tools/measure/large.py and
   largeedge.py): a generated 285 MB log of 3,000,000 short lines opens in 192 ms to the first window, the longest
   block 133 ms, and its index was done by the next check (the file in the disk cache); every window checked line by
   line against its numbers. The 25 MB capture log (very long lines): open without a block over 60 ms; a window swap
   blocks 80 to 148 ms (with 16 MB windows it was 313 to 432 ms, hence the 2 MB limit). What is left of that block
   is CodeMirror taking in the new window whole (setValue) and the long-line marks placed again; swapping only the
   lines that change is for step 4.
3. Host: piece table, edits from the page, undo / redo.
   **Built 2026-12-11** (LargeDoc.cs), as 3.3 describes. The host answers largeEdit (from and to as line and
   character, the text with the line ends it is to have in the file, join with the edit before), largeUndo and
   largeRedo; the page does not send them yet (step 4), so a large file stays read-only on screen. The file is now
   kept open for reading (one handle, a read at a time). Changed (the text differs from the file) goes back to
   false when every edit is undone; saving, which moves the point it compares with, is step 7. Not handled: a lone
   CR at the end of one piece and an LF at the start of the next count as two line ends (the editor sees one); it
   can only happen in a file with lone CRs as line ends next to LFs. Tested (LargeDocTests): random edits (typing,
   deleting within and over lines, line ends in the text) in UTF-8, UTF-8 with BOM, UTF-16 LE / BE and ANSI, with
   LF, CR LF, mixed and CR line ends, checked after each batch against the same edits on the whole text (the text,
   the line count, windows from random lines), then undone one by one back to the file and redone to the end;
   typing joined into one undo step and kept to a few pieces; an edit after an undo dropping the redo; everything
   deleted and typed again, and an empty file; more pieces than one block; a line longer than a window cut after an
   edit; the queue keeping the order. Measured in the tests: 1500 single-character edits spread over a 4000-line file
   (4864 pieces) took 370 ms in all, the whole text read back 174 ms.
4. Page: the window, the separate scroll bar, edits sent, selections beyond the window, copy.
5. Colouring in a worker with kept states.
6. Find, replace, replace all.
7. Save (streamed, by rename, undo kept), backup, elevated save.
8. Changes on disk as for any file (reload, Reload / Keep mine, removed), the copy at the first edit, appends
   followed.
9. The threshold from the measurements; openMaxSize and its question removed; the status bar and the tab's bar.

### 3.12 Tests

- Unit (LexPen.Tests): piece table (insert, delete, split, undo, redo, pieces in several sources, offsets in bytes
  and characters for UTF-8, UTF-16, ANSI); line index with checkpoints (CRLF, LF, CR, mixed, a file without a final
  line end, a line longer than a chunk); streaming find across chunk boundaries, a match of 10 lines found and one
  of 11 not; save writes exactly the pieces (byte compare with the same edits applied to the whole text); undo after
  a save gives back the text before it; an append detected as such, another change not; edits kept (Keep mine) after
  the original was changed, and saved over it; a change while the copy is still being made.
- Colouring: a file with a block comment opened far above the window is coloured the same as when opened whole.
- In the app, with generated files of several sizes (from just over the threshold to several GB; the largest size
  [not yet chosen]): open time to the first screen, scrolling to the end, typing at the end and the start, Ctrl+A
  then delete, Ctrl+A then copy, replace all, save, undo after the save, reopen and compare; memory of the host and
  the page [to be measured, not estimated].
- Responsiveness, for each of: opening, selecting the tab, the line index, colouring, find all, replace all, save,
  an append by another program: keystrokes typed meanwhile appear within the limit of 3.1, and the status bar shows
  the work.

## 4. Open questions

None.
