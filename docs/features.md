# LexPen features

Every feature in detail, by group. The short list is in the [README](../README.md#features); F1 in LexPen lists
every action with its key.

- [Editing](#editing)
- [Finding and moving around](#finding-and-moving-around)
- [How the text looks](#how-the-text-looks)
- [Preview](#preview)
- [LexPen as a previewer](#lexpen-as-a-previewer)
- [Compare](#compare)
- [Files and folders](#files-and-folders)
- [Tabs, panes, windows and projects](#tabs-panes-windows-and-projects)
- [Languages and themes](#languages-and-themes)
- [Settings, keys and menus](#settings-keys-and-menus)
- [Under the hood](#under-the-hood)

## Editing

- **Editor first**: files open in the editor. Markdown opens as the setting **Open markdown in** says
  (editor, editor and preview, or preview). **Editor** and **Preview** in the toolbar (and the View menu) are
  switches; one of them stays on (keys Ctrl+Alt+V, E and Ctrl+Alt+V, P). The splitter between
  them sets their widths (double-click: half and half).
- **Line commands** (Edit > Line commands): the lines of the cursors or selections (a selection ending at a line's
  start does not take that line; a column block: its lines; a fold moves as a whole), each one undo step.
  Duplicate (Ctrl+L, D: the cursor on the copy), Move up / down (Ctrl+L, Up / Down), Delete, Join (the indentation
  between the lines becomes one space). Moving with the keys starts move mode, an arrow up and down in the gutter of
  every line being moved: Up / Down move the lines on, PgUp / PgDn a page, Esc stops (as does any other key or a click). Delete and Join have no
  key; give them one in your keys.json.
- **Sort** (Edit > Sort...: the Sort panel, docked or floating as the other panels, View > Panels): sorts the selected
  lines (a selection that starts or ends inside a line takes that line whole; Edit > Sort... widens it so it shows),
  a block's part of its lines only (the rest of each line stays), else the whole file; one undo step. Sort keys, each
  a From and To column (To empty: to the line's end; in a block counted from the block's first column), its own A
  to Z or Z to A and its own Trim (compared without leading and trailing spaces; the text itself stays as it is); the first decides, the next ones break ties; dragged in the list (or Alt+Up / Alt+Down) to change
  their order, x or Delete removes one (never the last). Each key has a colour by its place: its lines in the editor
  and its number on the ruler (shown while the panel is) in that colour; the lines at Settings > Editor > Sort > Sort
  key lines: intensity (60% by default, so the first key's line stands apart from the cursor), shown only while the
  panel has the focus. From and To take digits only. Ignore case (on; off: the order AaBbCc,
  aAbBcC, ABCabc or abcABC, stated for A to Z), numbers by value (`file2` before `file10`; a decimal sign, default
  `.`, and characters to ignore, default comma and space), remove duplicates (by the keys or the whole line,
  ignoring leading and trailing whitespace if asked), remove empty lines. A preview (a double-click on a line: the cursor there in the editor) shows the first lines (Settings > Editor > Sort: 100 by default, or All; a preview
  that takes 2 seconds or longer says so, with that setting, a click on it opening the setting; the 2 seconds are a setting too) as they
  would come out, sorting only those; Apply sorts. A CSV sorts By columns (the default; its key columns marked in the column view) or As
  text: per key a column, compared by its type (numbers by value, dates as dates, empty fields last, values that do
  not fit their type after the ones that do), records moving whole, the header staying on top. Stored sorts (the
  Stored sorts tab: Select, Delete...; Save, Save as... on the Sort tab; Save as over an existing one warns first)
  are kept in `sorts.json`, for any file. Templates: stored sorts pinned as one (right-click: Pin as template / Unpin
  as template), first in the list above a divider; a double-click or Use as new starts a new sort from it (Save cannot
  change it), only its Edit works on the template itself. Right-click a regular one: Select, Rename..., Pin as
  template; a template: Use as new, Rename..., Edit, Unpin as template. A name another one has is refused;
  the sort as it is now is kept a moment after each change (not in the list) and LexPen opens with it again, with the
  name of the stored sort it came from (shown at the bottom, in italics when changed; Save stores it there, Revert
  goes back to it or to the template a new sort started from, not an undo; New starts a sort from the start; in a narrow panel Save, Save as..., Revert and New are under
  Manage); a stored sort is only written by
  Save or Save as. The actions `edit.sort`, `edit.sortAsc` and `edit.sortDesc` sort at
  once, with a stored sort's name as their parameter (keys.json, a macro) or without one (the whole line, a CSV its
  first column); sortAsc / sortDesc turn every key ascending / descending.
- **Multiple cursors**: Ctrl+Alt+click adds a cursor (held and dragged, it follows the mouse until you let go); on a
  cursor or inside a selection it removes that one, never the last. Ctrl+Alt+double-click selects the find match
  there (find bar open), else the word: Ctrl+F the text, then Ctrl+Alt+double-click the matches you want. With the
  keys, on the find bar's text (with its switches) or else exactly the selected text: Ctrl+Alt+Right / Left move a
  current occurrence (boxed), Ctrl+D, A adds it to the cursors and goes to the next, Ctrl+D, D (or R) removes it,
  Ctrl+D, C keeps only the current one selected (also Edit > Multiple cursors; past the end as find, the setting
  "At the end of the file"). Typing, Backspace / Delete, paste and Tab work on every cursor; each cursor moves as one
  cursor does (Left at a line's start stays there with leftWraps off; meeting cursors become one); with virtual space
  each one can stand past its line's end (one per line) and typing fills each line up to its own column. Esc: back
  to the first cursor. The bottom bar shows `3 cursors`, or `3 selected, at 4 of 9` with the occurrences.
- **Column mode** (Alt+C or Edit > Column mode; `COL` in the bottom bar, a click there ends it; the cursor goes
  past line ends in it, as with the setting above, so a block can start and end there; a block is always a
  rectangle, drawn past shorter lines' ends and copied with spaces filling them; Shift+End goes to the end of the
  head's line, pressed again to the end of the block's longest line; Ctrl+Shift+arrows step by word on the head's line; Alt+C with a selection turns it into a block, and a block back into a selection, from its anchor to its head): a drag and
  Shift+arrows (also Home / End / PgUp / PgDn) select a block, a rectangle that goes on past the end of short
  lines; tabs count to their tab stop. Without the mode Alt+drag and Alt+Shift+arrows make one. A key typed on a
  block replaces it on every line; Backspace / Delete remove its part and leave a cursor on every line, where
  typing then goes on (overwriting in OVR mode); a shorter line is first filled up with spaces, so the text lines
  up. Such a cursor on every line (a block of width 0) moves as a whole with Left / Right, Ctrl+Left / Ctrl+Right,
  Home and End, the step taken on the head's line; on a wider block over several lines Left / Right leave the
  cursors at its left / right edge (its columns go, its lines stay); Up / Down and the other keys end it at its head.
  Ctrl+Alt+Shift+arrows set the position of the cursor in a selection (the end Shift+arrows move) to another
  side, the selection staying as it is: on a block Left / Right to its left / right edge and Up / Down to its top /
  bottom line (two presses reach any corner); on another selection Left / Up to its start, Right / Down to its end.
  Tab / Shift+Tab indent the block's lines. Copy and cut mark a block on the clipboard (`MSDEVColumnSelect`,
  as Visual Studio and Notepad++; `[block]` in the clipboard list); paste puts a marked text in as a column at the
  cursor, and in column mode any text. A text of as many lines as there are cursors gives each cursor its line.
  Only with a monospaced editor font. The bottom bar shows the block's size: `Block 5 x 12` (lines x columns).
- **Cursor past the end of the line** (Options > Settings > Editor, off by default; always in column mode; a
  monospaced editor font only): Up, Down, PgUp / PgDn and a click keep the cursor in its column on a shorter or
  empty line (with wrapping on: its place on the row), Right goes on past the end, End goes to the real end.
  Typing or pasting there first fills the line with spaces (tabs with `useTabs`) up to the cursor; moving away adds
  nothing. Backspace there moves back, Delete fills and joins the next line on. The bottom bar shows the column.
- **The head of a selection** (and of a block, also past a line's end) shows a cursor, so Shift+arrows show where
  they are. Without wrapping the cursor can go as far right as you like; the editor scrolls along.
- **Home** (Options > Settings > Editor): the first non-blank character first, again: column 1 (the default); or
  column 1 at once. Shift+Home selects; in column mode a block goes the same way.
- **Left at the start of a line** (Options > Settings > Editor, on by default): Left (and Shift+Left) at the first
  column goes on to the end of the line above; off, the cursor stays there.
- **Ctrl+Up / Ctrl+Down**: the text scrolls a line, the cursor staying on its line; with a setting (Editor >
  Cursor) the cursor moves along, keeping its place on the screen, and at the end still goes on to the last line.
  Where nothing can scroll, a line at that edge flashes in the theme's warning colour.
- **Scroll sideways before the edge** (Options > Settings > Editor, 8 columns): without wrapping, the editor scrolls
  left or right when the cursor (or a block's head) comes that close to the edge, also past the longest line; on
  keys, not on a click.
- **Tab and indent**: two settings (Options > Settings > Editor > Tabs): the tab size (4) and the indent size (2);
  a language can set its own, and ask for real tabs (`useTabs`). Tab in a line's indentation (or with lines
  selected) indents to the next indent stop, Shift+Tab back; Tab after text goes to the next tab stop (spaces, or
  a tab). A tab is shown the same way: in the indentation as wide as an indent step, after text up to the next
  tab stop; the column in the bottom bar and column mode count it so.
- **Indentation while typing**: in those languages Enter gives the new line the indentation Format would give it,
  and typing a closing word or sign at the start of a line (`end if`, `else`, `}`, `</name>`) moves that line to
  its column.
- **Line ends**: a file keeps the line ends it was read with (CRLF, LF or CR), shown in the bottom bar; a file with
  more than one kind shows "Mixed" and is saved with the kind most of its lines have. A click on them in the bottom
  bar (or Convert > Line ends, or the action in F1) chooses another, written at the next save; choosing the old one
  again leaves the file unchanged. A new file gets the setting's (Options > Settings > Files, CRLF by default).
- **Whitespace at line ends**: saving removes the spaces and tabs at the line ends of the whole file (Options >
  Settings > Files, on; Ctrl+Z after the save gives them back). A language can keep some: markdown keeps up to two
  (a line break there); `trimTrailing` in its `language.yaml`.
- **Word completion**: Ctrl+Space (Edit > Complete word) lists what completes the word before the cursor: the
  keywords of the language at the cursor (a sql block in markdown: SQL's), then the words of the document that a
  "starts with" entry of the language stands for (`'@*'` in SQL: every `@word` of the document, `@@` only the `@@`
  ones; Perl's `$`), then the other words of the document (the closest first), then the language's snippets. Enter
  or Tab inserts (at every cursor), Esc closes. In a language of any case a keyword follows the case typed (`SEL` ->
  `SELECT`). The setting Show completions after a pause in typing (Editor > Completion, 0: off) opens the list by
  itself. The document's words are gathered in the background, so typing never waits.
- **Conversions** (every language; the Convert button `Aa` at the end of every bar, the Convert menu, F1): UPPER
  CASE (Ctrl+Shift+U), lower case (Ctrl+U), all of them in a menu at the cursor with Ctrl+Alt+C, smart capitalize (a capital after `.` and `:` with a space after them,
  after an empty line and at the start of the file), snake_case, camelCase, PascalCase, kebab-case, CONSTANT_CASE,
  tabs to spaces, spaces to tabs (the indentation, a tab per indent step) and remove whitespace at line ends. The
  case ones work on the selection (several, or a block: each) or the word at the cursor; the others on the lines
  of the selection or the whole file. One undo step each.
- **Reformat** (the Reformat button at the end of the bar, the Format menu; every language with format parameters):
  the selected lines, else the whole file; from another language's bar or submenu, its part. One formatter for
  every language (ASA, SQL, C#, Java, JavaScript, C++, PHP, Perl, PowerShell, AutoHotkey, Pascal, VB, VBScript,
  Ruby, shell, batch, JSON, XML, HTML, CSS, Python, markdown): indentation, line breaks and alignment by the rules
  each language names under `format:` in its `language.yaml`. Only whitespace and line breaks change, never a token
  (JSON keeps `1.0`, long numbers, escapes; comments stay). A part of another language (a JSON block, a fence) is
  formatted by its own rules and moves with the line above it. A mistake in the structure in the lines to format
  (an opener without its closer, a closer without one) leaves everything as it was; the message gives the line,
  the cursor goes there. The indent step is the indent size (the setting, or the language's `indentSize`), tabs
  where the language uses them. How it lays out, per language: Options > Settings, Languages, "Format: ..." (where
  the content after a `(` goes, the indentation from the block word or from its line, alignment, `and` / `or` at a
  line start, ...). Python keeps its indentation (only lines inside brackets are lined up), markdown its text (its
  tables are lined up); YAML is not formatted.
- **Language actions**: what Format does depends on the language of the file (`defaults\languages\<name>\language.yaml`).
  Markdown has the formatting; every language with comment markers has Toggle comment (Ctrl+/), Toggle block
  comment (Ctrl+Shift+/) and Remove block comment; Alt+Down / Alt+Up go to the next / previous section
  (a heading in markdown, a paragraph in plain text).
- **The Format menu** holds what the bar above the editor holds, for the language you are in: the comment items,
  then the bar's items in the bar's order with their icons (Format among them; Alt+R opens it). The **Convert
  menu** next to it holds the conversions (Alt+N). On a line of another language (a block, a fence, lines you
  set) each menu gets a submenu named after that language with its items, acting in that language; a language
  without items there (no bar) gets none.
- **Clipboards**: next to the Windows clipboard, LexPen has clipboards 1 to 9 (their texts shared by all windows,
  kept across restarts). Ctrl+Shift+1 to 9 selects one, Ctrl+Shift+` the Windows clipboard; Ctrl+C, Ctrl+X and
  Ctrl+V then work on the active one, which is each window's own (every window starts with the Windows clipboard). The bottom bar shows it (Clip: Win, Clip: 3); a click there or Ctrl+Shift+C lists them
  with the start of their text; so does the ribbon's Clipboard corner, under it. The Clipboards pane follows the
  Windows clipboard, also when another program copies.
- **Exchange with clipboard** (Ctrl+Alt+X, Edit > Exchange with clipboard, the editor's right-click on a selection,
  the ribbon's Home > Clipboard): the clipboard's text takes the selection's place and the selection goes onto the
  clipboard, in one undo step; the pasted text stays selected, so the same again swaps back. On the active clipboard,
  or from the ribbon button's list on another (Windows, 1 to 9). Blocks and several selections as Cut and Paste do.
  Nothing selected or an empty clipboard: nothing, with a message.
- **Character picker** (Edit > Insert character..., Ctrl+Alt+U, or a click on the code in the bottom bar): a window
  of its own like the Windows Character Map, not in the way of the document: every character of the editor font in
  a grid, drawn in that font, a heading per Unicode block and the blocks at the side; All characters shows every
  assigned one (those the font lacks marked). Search by code (`e9`, `U+E9`, `#233`), entity (`&eacute;`), the
  character, or words of its name (Windows' names, as in the Character Map). A click or Enter adds a character to
  the field below; Insert puts the field at the cursor(s) of the LexPen window you worked in last, which comes to the
  front, and the picker stays open with the field kept (Clear empties it), so you can move the cursor and go on. A
  double click puts one character there at once, as does Enter on a code in the search. It shows the character at
  your cursor, recently used ones on top, and keeps its place and size. The bottom bar shows the code of the
  character after the cursor (`U+00E9`; a byte the encoding could not read as `0xFF`; at a line's end `LF` or
  `CRLF`, at the end of the text `end`), with its name in the tooltip.
- **Paste or drop images**: Ctrl+V of a picture or an image file (with the Windows clipboard active), Format >
  Insert image from clipboard (Ctrl+T, I), or dropping an image file (also from the tree) on the editor, inserts
  an image link. An image in the document's folder or below it is linked where it is; one elsewhere, and a pasted
  picture, is copied to a folder named after the document (`readme.md.images`). With Shift held (or Ctrl+Shift+V,
  Edit > Paste image) LexPen asks: relative path, absolute path (`D:/x/y.png`), copy to the document's folder, or
  copy to its image folder. In a macro: `imageFromClipboard` (as Ctrl+V, no question; also for a macro started from
  the command line, after a screenshot) and `pasteImage` (as Ctrl+Shift+V, it asks).

## Finding and moving around

- **Occurrences**: select text and right-click > Show all occurrences of this selection (or Edit > Show all
  occurrences): it is marked everywhere in the document, in the editor and the preview, in a colour of its own
  and on the scroll bars, and the cursor stays. The Occurrences bar shows the text (edit it, Aa / W / .*) and the
  count; First goes to the first occurrence (most times its declaration; Ctrl+Alt+- back), Clear clears them. Find works beside it.
  Ctrl+O opens the bar and puts you in its field; Ctrl+Shift+O clears them. The line numbers of lines with an occurrence are marked in its
  colour, the first one's line as the first occurrence (View > Gutter > Occurrences switches it).
  Options > Settings, Find > Occurrences: when the bar shows (never, while an occurrence is active, or always), a double click on a word in the editor,
  every selection you make of a minimum length, Found occurrence: marked with (a background, a box, both: its own,
  not Find's), and Found first occurrence (underlined by default; as the others, a background, a box, or both).
  View > Occurrences clears them and
  shows or closes the bar.
- **Find bar** (Ctrl+F; Ctrl+R with its replace row): in the editor or the preview of a pane. Labels Find and
  Replace with; the Replace button opens the replace row: Replace all (Alt+A while the bar has the focus; one undo
  step), Replace (this match, then the next; with none chosen yet first to the next, to see it), Skip (F3) and
  Previous (Shift+F3). Each Replace is its own undo step. Text selected in the editor when the bar opens is where it
  finds and replaces (several selections, a column block per line), marked while the bar is open; the count says "in
  the selection"; F3 keeps to it until the next Ctrl+F or Ctrl+R. In the replacement `^p` is a line break (with the
  file's line end), `^t` a tab, `^^` a caret; with a regular expression `\n`, `\t`, `$1`, `$&`. The `?` button lists
  every code, the same list as F1. F3 goes on from the cursor: in the editor, in the preview (its cursor,
  placed by a click or the keys) and in a PDF (where it was clicked: a caret there
  until F3 shows the next match), else from the match before.
  A click on the count ("3 of 13", an icon after it): the same search, with its switches, in the Search pane on this
  file, every match in a list there. Also on a PDF:
  its matches per page ("p. 12"), a click shows the match there (read-only: no Replace). F3 and
  Shift+F3 go to the find bar or the Search pane, whichever was used last: an "F3" tag in each, lit where F3 goes (a
  click on it moves F3 there); the Search pane's F3 steps through its results, opening their files. Switching, the one
  taking over flashes once.
- **Search** (Ctrl+Shift+F): in the current file, the open files (unsaved edits included) or the files in the
  folder (the open folder, otherwise the folder of the current file), with match case, whole word, regular
  expressions and, for the files in the folder, Known (known file types only: a language LexPen knows, not .bak
  copies and the like; Find references turns it on). Previous, Next and an F3 tag as in the find bar.
  Codes: `^p` line break (CR, LF or CRLF), `^t` tab, `^?` any character, `^#` digit, `^$` letter,
  `^w` spaces or tabs, `^^` the `^` itself. Click a result to go there (in its file's tab, else a new one; Alt+click:
  in the active tab, unless it has unsaved changes, and Back returns; Ctrl+click and Shift+click as in the Folder
  pane: the other pane, a new tab). The Search pane can float in a window of its
  own (and back), as the Folder pane (its tab's right-click menu).
- **Replace in files** (Ctrl+Shift+R, or the Replace button in the Search panel): a Replace with field, and a scope
  In selection (the editor's selection when the search runs: one, several or a column block, marked while the
  results show). Replace on a result (one undo step), on a file's head (that file) or Replace all (Alt+A in the
  panel). Before Replace all and Replace per file a window shows every change (the old text crossed out, the new
  marked), each with a check box; Apply makes the checked ones. Two settings (Find) say when it shows: Preview
  Replace all (the selection, the file, the open files) and Preview Replace in files (Files in folder), both on;
  Preview... shows it at any time. An open file is changed in its editor (Ctrl+Z per file, left unsaved); a file in
  the folder that is not open is written at once, with its encoding and line ends, without undo and without a copy.
  Read-only files are skipped and said so; a file changed since the search is searched again first. The codes
  `^p`, `^t`, `^^` (with `.*`: `$1`, `  `^w` spaces or tabs, `^^` the `^` itself. Click a result to go there.
`, `
`, `	`) as in the find bar; the `?` button lists them.
- **Where a line jumped to lands**: a find, a search result, the next compare difference, a bookmark, a highlight,
  Go to line and a click in the outline bring the line into view the same way (Editor > Jump to a line), in the
  editor and in the preview. Out of view: 5 lines from the edge it comes
  in at (the bottom going down, the top going up), or centred. Already in view: the view stays unless the place is
  within those lines of an edge, or centred. The number of lines is a setting (0 to 20). Sideways (without wrapping)
  the start of the place stays at least Scroll sideways before the edge columns from the left and right edge; the
  whole place is in view when it fits.
- **Go to definition, find references** (Go menu; F12, Alt+F12, Shift+F12): F12 goes to the definition of the name at
  the cursor (a procedure, function, class, table, ...) in the open files and the folder (the Folder pane's, else the
  file's own), its subfolders too; more than one: a list to pick from. The name is compared without what qualifies
  it (an SQL owner such as `dba.`, a C# namespace or class): `call proc_name` finds `create procedure dba.proc_name`;
  the qualifier only orders the list. F12 shows it in the other pane, this document staying as it is; Alt+F12 in
  this tab, as a link (a new tab beside it when this document has unsaved changes); Ctrl+F12 in a new tab beside
  this one. Back returns to the line it was pressed on. Three actions, so the keys can be changed. Shift+F12
  searches the folder for the name, whole word, known file types only, in the Search panel. What a definition is
  comes from the language pack: the outline groups it marks `definition: true` (languages\README.md).
- **Position back / forward**: every document keeps the places its cursor jumped from: a move of more lines than
  the setting A jump (Editor, 10 by default) without typing (go to line, a bookmark, the outline, Ctrl+Home, a click
  far away), and always a found item (find, the search in files), however close. Ctrl+Alt+- goes back, Ctrl+Alt++
  forward again; also the mouse back / forward buttons. A place moves with the edits; one whose line was deleted is
  skipped. Past a document's places, back goes to the file the tab showed before (a link followed, Go to definition,
  a click in the Folder pane or the search results that showed another file in the tab, also with Ctrl in the other
  pane), at the line it was on. With no place left to go to, a line flashes at the top and the bottom together (one edge alone means the
  text's top or end). Ctrl + the mouse buttons go through the tabs and files of the window instead (View > Back /
  Forward in the window), like a browser.
- **Bookmarks**: 1 to 9 and unnumbered ones, at a line and column, kept per file. Ctrl+1, S stores bookmark 1,
  Ctrl+1, 1 (or Ctrl+1, Ctrl+1) goes there, Ctrl+1, T toggles, Ctrl+1, C clears; Ctrl+K, 1 and Ctrl+Q, 1 as in
  WordStar and Delphi; Ctrl+K, K / N / P / L for unnumbered ones, next, previous and the list. They follow
  inserted and removed lines, and are found again by their line text when the file changed outside LexPen.
  They work in the preview too, at the preview's cursor, and the preview shows them at the far left of its text.
  In a PDF too, where it was clicked last (else the top of the view), with a narrow gutter of its own at the left of
  its pages showing them; a click there toggles an unnumbered one on that line. The lists show its page (p. 12).
- **Next / previous block**: Alt+PgDn goes to the next block at the cursor's level; with none left at that level, a
  level out. Alt+PgUp goes to the header of the cursor's block, and from a header to the previous header at its
  indent (none: the header around it). A block is a line with the lines indented under it (and
  its closing `}`); in markdown a heading with its section. With Shift it selects; in the preview it moves the
  preview's cursor.
- **The preview's cursor**: every preview has a cursor of its own, beside the editor's. A single click places it
  (a double click still moves the editor's cursor), and the arrows, Ctrl+Left / Ctrl+Right, Home / End,
  Ctrl+Home / Ctrl+End and PgUp / PgDn move it, the view following. It starts at the top of the view when the
  preview opens. With the focus in the preview, the bookmark keys work at it, also with the editor beside it.
- **Highlights**: select text in the editor or the preview and Highlight it (Ctrl+F8, Edit > Highlights, or the
  right-click), as with a highlighter pen; any kind of file. A highlight belongs to the document: every editor and
  preview of it shows it, and it moves with your edits. Ctrl+F8 on a highlight with nothing selected removes it;
  Selection to highlight only adds; overlapping ones merge. A highlight can carry a note (Highlight note...): a
  tooltip and a small sign at its end. A note on text not highlighted yet (the selection, or else the word at the
  cursor or right-click) highlights it once the note is written; cancelled, nothing is highlighted. F8 / Shift+F8 go to the next / previous one. The highlights window
  (Ctrl+Shift+F8) lists them with their notes, for this file or all files, with a search (notes and text, as you
  type); a click or Enter goes there and the window stays open. Kept per file in LexPen's store, or with Files >
  Highlights next to the file as `name.ext.lph` (it then travels with the file; not listed in the folder pane, the
  file gets a mark). A file changed outside LexPen: they are placed again in the background (never holding up
  opening it), moved with their text, `adjusted` when their text changed a little (dotted until Keep), `detached`
  when it is gone (kept in the window, Attach to selection puts it back). Look: Editor view > Highlight and
  Preview > Highlight; marks on the scroll bar.
- **Outline**: the headings of a pane's file beside its text, on or off per pane: the outline button in that pane's tab
  strip, or Ctrl+Alt+V, O for the active pane; click one to go there (preview and editor). It sits at the right of
  the text, or drag its tab (or its right-click menu) to put it at the left or under the text (its entries then in
  columns); its area closes to a strip as the window's dock areas do. Each editor pane has its own place for it.
  Dragged into a dock area of the window (or floated) it is the window's outline: it shows the active document
  whose pane has no outline of its own; dropped back at an editor pane it is that pane's own again. Beside the text
  its first entry is at the height of the text's first line. The entry above the cursor is highlighted (in the preview: the one at the top). Its width can be dragged.
  Languages from an UltraEdit word file show their tag groups as UltraEdit's function list does: a header per
  group (TODO, Procs/Funcs/triggers, Regions, Tables for ASA; Functions, Classes, ...), its entries in line order;
  a click on a header folds it (kept per language), and a folded group opens when its entry is the one you are at.
  Right-click the outline (or Options > Settings, Outline): all groups together in line order, and a bullet in the
  group's colour in front of each entry. While the outline is open the same bullets stand in the gutter, on the
  lines of the entries. A click on an entry shows it (the cursor stays where it is), a double-click puts the cursor
  on its text, a long click is a sneak preview: the entry is shown while the button is held (moving along the
  outline shows the entry under the pointer), and on release the pane is back where it was. It stands out (a frame,
  a badge, a tint), or has a theme of its own: Options > Settings, Outline, Theme of the sneak preview (a light one
  next to a dark editor). Right-click > Float in a window of its own: one outline in a window of its own
  (another monitor too), titled with its document; it shows the active document when that pane has no outline of its
  own. Back in the window puts it at the pane it shows; closing it just closes it. A language without an outline
  (JSON, for example) greys out the pane's button and hides its outline; a floating one stays open, empty.
- **Locate the cursor**: a short tap on Ctrl alone shows rings, in the find box's colour, shrinking onto every cursor,
  in the editor and in the preview (its own cursor; not in a PDF), in both panes when two show (side by side, a
  compare); a cursor out of view gets a marker at that edge (top: higher, bottom: lower) with its line number, several in one
  direction one marker with the count. A double tap scrolls to the cursor first (setting, off by default). Also View >
  Locate the cursor; settings in Editor view > Locate the cursor (on / off, the longest tap).
- **Ctrl+Tab / Ctrl+Shift+Tab**: the next / previous tab in tab bar order; after the last tab of a pane on to the first
  one of the other pane, before the first one to the last one of the other pane (a hidden pane is passed).
- **F4**: the document active before this one, in either pane; F4 again goes back.
- **Ctrl+PgDn / Ctrl+PgUp**: the next / previous entry of the outline (a heading, a procedure, ...), also when the
  outline is not shown; with Shift: selected to it. In the preview its cursor goes there.
- **Ctrl+Shift+F1**: the keyboard to the next part of this document (editor, preview, outline; a part not shown is
  passed). **Shift+F1**: the keyboard to the other document pane (when shown). Next / previous document (recently used or tab bar order, the setting Document order)
  and next / previous pane (the sidebar, the documents) have no key by default (F1, keys.json).
  The part the keyboard is in has a border, dimmed while the focus is elsewhere. In the outline: Up, Down, PgUp,
  PgDn, Ctrl+Home, Ctrl+End, Enter.

## How the text looks

- **Gutter**: the cursor's line number is bold (the gutter's backgrounds mark other things); a line with a highlight
  has the gutter's right edge in the highlight colour (View > Gutter > Highlights); line numbers, bookmarks, change markers (not saved yet), git markers (changed since the last commit;
  a click shows the old text and can revert the block) and fold markers (heading sections and code blocks in
  markdown, braces or indentation in code). View > Gutter, or a right-click on the gutter, switches each column. Line numbers: none, every 10 (a
  dash at 5, a dot on the others) or every line; absolute or relative to the cursor line (then Go to line starts with
  "+" and the caret after it: a number goes down, -n up, Backspace and a number to that line). The cursor's line is marked in the
  gutter, in the colour the ruler shows its column in (setting Show cursor location in the gutter).

  ![The gutter with every marker](img/gutter.png)

  What the gutter shows, left to right (the line numbers refer to the image, the Dark theme):

  | Where | Marker | Meaning | Switched by |
  |---|---|---|---|
  | Line number | Bold, on the selection colour (line 9) | The cursor's line. Bold always; the background with Show cursor location in the gutter | Settings, Editor view |
  | Line number | The occurrence colour (lines 5, 11, 12) | A line with an occurrence of the Occurrences bar | View > Gutter > Occurrences |
  | Line number | Underlined (line 5), or as Found first occurrence says | The line of the first occurrence (most times where it is declared) | Settings, Find > Occurrences |
  | Line number | The find colours (lines 15, 17; the current match darker) | A line with a match of the find bar | Settings, Find > Mark the line numbers of lines with found text |
  | Bookmarks | A number (line 5) | Bookmark 1 to 9 (Ctrl+1, S stores 1; its number in the theme's dark on its accent) | View > Gutter > Bookmarks |
  | Bookmarks | A flag (line 15) | An unnumbered bookmark (Ctrl+K, K, or a click here) | View > Gutter > Bookmarks |
  | Change markers | A bar in the warning colour (line 17) | Changed since the last save | View > Gutter > Change markers |
  | Git markers | A green bar (line 7) | Added since the last commit | View > Gutter > Git markers |
  | Git markers | A light brown bar (lines 11, 12, 17) | Changed since the last commit (a click shows the old text) | View > Gutter > Git markers |
  | Git markers | A red triangle (line 13) | Lines removed there since the last commit | View > Gutter > Git markers |
  | Fold markers | A triangle (lines 4, 10, 16) | A block that can be folded (a click folds it) | View > Gutter > Fold markers |
  | Right edge | A strip in the highlight colour (line 6) | A line with a highlight | View > Gutter > Highlights |

  The yellow line beside the text is not in the gutter: it is the indent guide of the block the cursor is in.
- **Ruler, column guides, tab stops and helper lines**: View > Ruler shows the columns above the editor (the
  cursor's column marked). Column guides are faint lines after so many characters: a first one, then one every step,
  and one more (as 80), in the settings (Editor view > Ruler and column guides). The guides have a colour of their own (a theme
  colour, default the border colour); three intensity sliders there, for the column guides, the helper lines and the
  tab stops, mix each line's theme colour into the background, so they are lighter by day and darker at night (a
  colour from Other colour... is drawn as picked). A click on the ruler sets
  a tab stop or a helper line for this document; click its handle to remove it, drag it to move it. Right-click
  opens a panel: on top the actions (Add a tab stop / Add a helper line at that column, a plain click then adds that
  kind; on a line Tab stop / Helper line, checked by what it is, and Remove this line; clearing; Cancel), below them
  Settings: the colour of the line to add or of that line, where a click only moves the check and the panel stays
  open until an action. A tab stop is a line through the text: Tab before one goes there with spaces, Shift+Tab back
  to the one before; past them Tab and Shift+Tab work as always. A helper line only shows (on the ruler only its
  line, no handle). The buttons above the line numbers: Clear, "Use rulers from:" and "Copy these rulers to:" another open
  document (both kinds; the list says which way).
  Kept per file for the last 100 files with lines, and for drafts. Actions tabAdd / tabRemove / helperAdd / helperRemove (with
  a column, or at the cursor), tabClear and helperClear. A monospaced editor font only.
- **Indent guides** (Options > Settings > Editor view): a thin line at the indent of every enclosing line, from
  the indent to the unindent; an empty line takes the level of the lines around it. In the comment colour (the
  default), a colour per level (rainbow: theme colours `guide1` to `guide6`, lighter at night), one colour you
  choose, or off; an intensity slider fades them into the background. The guide of the block the cursor is in (on
  a line such as `begin`: the block it opens) shows in a colour and intensity of its own (default the find box's
  colour). A colour is one of the theme (it follows the theme) or one you pick. The editor only.
- **Invisible characters** (Options > Settings > Editor view > Invisible characters): spaces and tabs, and line
  ends (each off by default, apart): in the editor a space shows as a small dot and a tab as an arrow; line ends as
  a pilcrow (CRLF), the LF sign or the CR sign, the last line none, in the theme's `whitespace` colour. Characters that cannot be
  seen (on by default): a control character as `0x1B`, an invisible sign as `U+200B`, in a box in inverted
  colours, still one character (one step of the cursor, removed whole). A byte the encoding of the file cannot
  read (a file with a byte order mark, UTF-16) is kept as it is and shown as `0xAB` in red; saving writes it back,
  so a file is never changed by opening and saving it.
- **Inline code**: code within a line of text (in markdown the text between backticks) in a rounded box in the
  editor, in the theme colour `inlineCode` (in the shipped themes 14% of the text colour in the background; its
  text `inlineCodeFg`, the theme's accent half and half with the text colour), at
  Editor view > Inline code > Inline code: intensity (100% the colour; 0% no box; up to 200% further from the
  background). The preview shows it the same way, in its code font. Code blocks stay as they are.
- **Wrap long lines** (View menu, Alt+Z, on by default): in the editor. The code blocks of the preview have a
  setting of their own (Options > Settings > Preview, on by default). A line of more than 10,000 characters always
  wraps in the preview: one such coloured line makes the browser freeze for seconds on every mouse move (see
  docs/plans/executed/PLAN-long-lines.md).
- **Scroll bars with an overview**: the editor's vertical scroll bar is a strip that marks where in the file the
  find matches (while the find bar is open, every one of them), the unsaved changes, the git changes and the bookmarks
  are, with a block for the part in view. Drag the block to scroll (it holds on a mark it comes near); a click on a mark
  puts the cursor on its line (the block lands on the mark), a click elsewhere scrolls there and the drag goes on from
  there; the wheel over it scrolls; the tooltip says what a mark is. The horizontal scroll bar has the same look.
  Settings, Editor view > Scroll bars: their width (10 to 40 px) and which marks show (also View > Scroll bar marks).
  The preview has the same strip in place of its scroll bar: the highlights, the find matches, the bookmarks, the
  unsaved and git changes at the height their text is shown at, and the editor's cursor line; a click on a mark brings
  it to the middle of the view.
- **Fonts** (settings window, F1): the editor font and the app font, each with a size in points, and the
  editor's line height; every window follows a change. A font's "..." opens the font window: every font in its own
  font, a filter, Monospaced only, a preview with text of your own, and the size. In the editor Ctrl+= / Ctrl+- / Ctrl+mouse wheel change
  the editor font size, Ctrl+0 sets it back to the default. The preview keeps its own look.
- **Zoom per screen**: the zoom (Ctrl+= / Ctrl+- / Ctrl+mouse wheel: the editor font size in the editor, else
  the preview) is kept per monitor, on top of the font sizes in the settings.
- **Bottom bar**: at the left both panes, each a page with an arrow to where it is (left / right, or up / down
  when above each other) and an eye: struck through while the pane is hidden, grey while it has no documents. A
  click on the eye shows or hides the pane; hiding one while the other is hidden shows the other (never both
  hidden). Then line and column (and the size of the selection or block), COL (column mode), INS / OVR (Ins), encoding, line endings (click: choose),
  language, the active clipboard and a pending chord. "Long line: colour stops at 10,000 characters" when a
  line is that long (the editor colours a line up to there). At the far right a heartbeat (- \ | /) turns
  while LexPen responds; when it stands still, LexPen is busy. The bottom bar can have a font and size of its own.

## Preview

- **Rich rendering**: GitHub-style markdown plus footnotes, definition lists, task lists, emoji,
  ==highlight==, sub/superscript, heading anchors, YAML front matter, syntax highlighting (highlight.js),
  math (KaTeX) and diagrams (Mermaid). KaTeX and Mermaid load only when a document needs them.
- **Line breaks**: by default a single line break inside a paragraph renders as a space (CommonMark, as GitHub
  shows `.md` files). **Single line break starts a new line** (a setting) renders it as a line break.
- **Local images**: images referenced by relative path are served to the page from disk.
- **Links to other files**: a click on a relative link shows that file in the same tab (Back returns); Shift+click
  or Ctrl+click opens it in a new tab. A web link opens in the browser.
- **From the preview to the editor**: a double click on a word in the preview puts the editor's cursor on that word
  in the source text, selected, and the editor gets the focus: markdown (bold, links, lists, tables, fences),
  code shown coloured, front matter. On something markdown made up (a list number, a picture): the start of its
  line. A tab shown as preview only becomes split view; with the document in the editor in the other pane, that pane
  takes it. Back (Ctrl+Alt+-) returns to where the cursor was.
  The other way: a bar at the preview's left edge beside the block that holds the editor's cursor line, in the
  cursor's colour (as on the ruler and in the gutter), and over it in the accent the rendered lines of the cursor line
  itself (a line of code: that line); a preview with a theme of its own uses its own colours. After a cursor move,
  with the cursor in the editor's view, the preview scrolls so the cursor's line is at the same height as in the editor.
- **CSV as columns** (`.csv`, `.tsv`, `.tab`, `.psv`; any document by View > Read as CSV): opens in split view, the
  editor with the file as it is, the preview as columns: each value in its column's format and alignment, the original
  text when the mouse rests on it, a value that does not fit its type marked, the lines before the data folded, the
  header kept at the top, a current cell (a click, or the arrows, PgUp / PgDn, Home / End, Ctrl+Home / Ctrl+End, Tab /
  Shift+Tab (on to the next row at the row's end) move it; the bottom bar names it; Shift with those keys or with a
  click selects the rectangle of cells from it, and Copy as Markdown table (the right-click) copies that selection,
  or the whole table, as a lined-up pipe table of the shown columns in their order), only the rows in view drawn (the
  view of 100,000 rows measured at under half a second). The bottom bar names the row and column under the mouse or
  the editor's cursor; a double click on a cell puts the editor's cursor on that character. How the file is read is
  detected when it opens (delimiter, quote, lines before the data, header, per column the type), and set in the
  Columns pane (View > Panels, or the column view's right-click > Columns...): delimiter (more than one character
  too), quotes (start and end may differ, per column too) and their escape, the first data line and the header line;
  per column the type, Replace (a regular expression, and what a match becomes: every value through it before it is
  read, `null` to nothing; the file stays as it is), Read as (decimal and thousands sign, a date pattern: `fff` a fraction of a second, `K` the
  zone; Local shows a date with a zone in Windows' time zone; Patterns... lists common patterns with how many of the
  column's values each reads, Guess fills it from the values, the line below shows the first value as read or the
  first that does not read; choosing Date fills an empty Read as with the guess), format (`#,##0.00`, `dd-MM-yyyy`),
  alignment, trim, shown, width and order; ticked columns take a value set in one of them; a warning counts the values
  that do not fit; the Definition tab shows it all as CSV on the Web (CSVW) text. Apply keeps it in LexPen
  (`file-columns.json`), or next to the file (the pane's Settings kept: in LexPen / next to the file;
  `name.csv-metadata.json`, which other tools read too; the Folder pane marks such a CSV and does not list the
  metadata file beside it (one whose CSV is not there is listed), its right-click Keep column settings of name.csv in
  LexPen only deletes that file, LexPen keeping the settings); a definition from there is read first, also the
  folder's `csv-metadata.json`. In the column view the header is the ruler: drag an edge to size a column (double
  click: to its longest value), drag a name to move it. A right-click on a column opens a small box beside it (its
  title drags it; the next one opens where it was left) with that column's settings (name, type, quotes, Read as,
  format, alignment, trim, width, shown), shown at once as you change them (Esc or Cancel: back as it was), and
  buttons to move it left or right, fit it, hide it, Column info and More...; beside the columns the right-click shows
  all columns again, opens Column info (per column its longest and shortest value, empty ones, ones that do not fit)
  and Write the columns in this order (the editor's text rewritten in the shown order, as one undo step). The find bar
  on a CSV has a column list (All columns, or one) and By row / By column (down a column, then the next, in the order
  shown); it starts from the current cell (in the editor: the cursor's), finds in the values as shown in the column
  view and in the file's text in the editor, and marks the cells with a match; Replace (by line) works with All
  columns, By row. Settings > Preview > Columns (CSV): the widest column (40 characters), the header at the top,
  alternate row colours (on; a colour of the theme or one you pick, and how much of it is mixed into the background),
  detecting a file's build.
- **CSV definition from a macro**: `csv.delimiter`, `csv.firstDataLine`, `csv.header`, `csv.quote`, `csv.escape`,
  `csv.column <place or name> "attribute" "value" ...` and `csv.columnOrder` set how the active document is read and
  shown, as Columns... does (also from keys.json). While recording, what you change in Columns..., a column's box and
  the column view (move, size, hide, show) is written as these steps, only what changed.
- **PDF**: a PDF opens in a tab of its own on the preview side, read-only, drawn by pdf.js. It is a PDF by what it
  holds, not its name (a PDF named `.bin` opens as one; a text file named `.pdf` opens as text, said so); its language
  stays PDF (dimmed in the bottom bar), and PDF cannot be chosen for a text file. A file that is neither text nor a
  kind LexPen knows opens in Hex (below). It follows the mode:
  a page that does not suit it (a light page in dark mode, a dark one in light mode, by its brightness against a
  threshold, 50 %) is turned round with its colours kept, its paper the preview's background; a page that suits it
  stays as it is. The bar above it (where other files have theirs): follow the theme / the original (kept per file),
  the threshold, fit the width / the page, zoom (also Ctrl+mouse wheel), the page and previous / next; the right-click
  has the same. The mouse wheel and the keys scroll it (Ctrl+Home / Ctrl+End its start / end; Home / End and Ctrl+Left /
  Ctrl+Right its left / right edge, zoomed in); it keeps its place when its tab is shown again. Its bookmarks
  (chapters and their parts) are in the Outline pane. Your own bookmarks (Ctrl+K, 1, Ctrl+K, K, F2, ...) work in it as in a
  text file, shown in a narrow gutter at its left and on the scroll strip, found again by their text when the PDF
  changed. Highlights with notes on its text (Ctrl+F8, Edit > Highlights,
  the right-click), listed in the Highlights pane by page; kept in LexPen, next to the file (`name.pdf.lph`) or inside
  the PDF as its highlight annotations (other PDF readers show them; moving them in or out asks first, and Save
  writes the PDF, a .bak first); the bar's Highlights list chooses where. A PDF's own highlights are listed too; kept
  elsewhere they are marked as the PDF's and stay as they are. The find bar (Ctrl+F, F3) searches its text. Its
  scroll bar is the preview's strip, with marks for find matches, highlights and chapters. Opened again, it is where
  it was read last (its page, the place on it, its zoom; the last 100 PDFs).
- **Hex** (View > Hex, the top bar's Hex, the ribbon's Arrange > Mode): a tab as its bytes, per line the
  offset, the bytes in hex and the same bytes as characters (one byte, one character: Windows-1252; a control or
  undefined byte a dimmed dot). Settings, Editor view > Hex: the bytes on a line (16) and an extra space after every
  so many (8; 0: none). A file that is neither text nor a kind LexPen knows opens in Hex only (up to 64 MB; "Bytes" in
  the bottom bar) and is saved as its bytes; also in a tab that had another file, which then goes back to Text for a
  text file, unless Hex was chosen for that tab (the ribbon: Hex not chosen has a dotted line). A PDF has no Text or
  Column mode, Hex it has; Editor is greyed out for it (the ribbon and the top bar). A text file in Hex
  shows its text as the next save writes it (encoding, BOM, line ends, unsaved changes included); a change goes back
  into the text as one undo step, a byte its encoding cannot read showing as 0xAB there and saved back as it was.
  Editing, in either part (Tab between them): a hex digit
  (either case) or a character overwrites; the cursor's byte is coloured in its part, underlined in the other. Delete
  and Backspace never remove a byte: in the hex part they remove one digit (the other stays where it is, the gone one
  counting as 0 when the cursor leaves: 3F becomes 0F or 30), in the text part they set a byte to 00. Typing never
  changes the length; that is a choice each time: the right-click's Insert bytes... (zeros), Fill with 00 and Delete
  bytes on a selection (Shift+arrows, dragging), Ctrl+X (Cut and fill with 00, or Cut) and Ctrl+V (Paste over, the
  same length, stopping at the end; or Paste in). Copy gives hex digits from the hex part, text from the text part;
  that copy pastes back as the same bytes in either part. The hex part takes hex in the usual notations (3F 00 A1,
  0x3F, $3F, \x3F, #3F00A1, &H3F, %3F, 3Fh, 3F:00:A1), the text part any text.
  Changed bytes are coloured until saved; Ctrl+Z / Ctrl+Y; Ctrl+F, F3 find hex (the usual notations) from the hex part,
  text (either case) from the text part.
- **Preview zoom**: Ctrl+= / Ctrl+- / Ctrl+mouse wheel over a preview. The level shows at the right of the top
  bar (click it for 100%) and is kept.
- **Safe by default**: a Content Security Policy blocks scripts embedded in a document's raw HTML.
- **Print** (File > Print..., Ctrl+Shift+P; the Folder pane's right-click > Print... on a file, without opening it):
  a window with the pages as they will come out and the options beside them. Source: the Editor (in lines, coloured,
  line numbers) or the Preview (markdown rendered, a CSV as its table, code coloured without line numbers), a PDF's own pages (its images at a zoom:
  auto, fit to width / height / page, a percentage); the whole document, the selected lines or pages (typed, or
  clicked in the preview). Paper, orientation, margins (each side its own), a frame, a header and a footer (each a text at
  the left, in the middle and at the right, with codes: $F the file name, $A with its path, $P the page, $T the
  number of pages, $D the print date, $M the file date, in a date format of your own; **bold** and *italic*; without
  $T a page range prints
  without waiting for the rest), fonts and sizes, the colours (the theme as on screen, another theme, black and white,
  greyscale; the background between the margins or white paper; a dark page is warned about), the highlights (shaded, underlined, dotted, wavy, a box, bold; their colour and intensity) and their notes (a
  number in the text; the notes in the left or right margin, at the bottom of the page, or at the end; their size). Print sends
  it to the printer (its copies, two-sided and colour; Printer settings... opens the printer's own dialog, in step
  with these options both ways); Save as PDF writes the same pages to a file. The settings come back the next time,
  and can be stored by name, with templates, as the Sort's (Stored settings).
- **No browser menu**: where LexPen has no right-click menu of its own, there is none; the browser's (Cut, Copy,
  Paste) only on a text field or a selection. The editor's and the preview's keep their Highlight items, panels never
  show them.

## LexPen as a previewer

Programs that show previews (Explorer's preview pane, Outlook's attachments, file managers such as Foldex and
Xplorer2) can show a file in LexPen, inside their own window. LexPen is a Windows preview handler, served by
LexPen.exe itself (a LexPen that runs serves the previews; with none running, Windows starts one without a window,
which ends a while after the last preview).

- **Registered how**: Settings > General > Previewer > LexPen as a previewer: Not registered, For the current user
  only (the start's default; no administrator rights), or For everyone on this computer (Outlook offers only those;
  changing it asks for administrator rights). The setting shows how it is now.
- **Which file types**: File types, the Preview column: checked, Explorer previews that extension in LexPen; the
  previewer that was there before is kept and comes back when you uncheck it. "Previews now with" says what Windows
  uses now.
- **How a program may give the file**: by its path, as a shell item, or as a stream of its content (three settings,
  all on). With the path or the item, bookmarks, highlights, the language and the place are kept for the file and
  Edit... works; a stream (Outlook's attachments) is shown with nothing kept, and the status bar says so once you make
  a highlight.
- **What it shows**: the file in LexPen's preview, read-only: markdown rendered, code coloured. The switches above it
  show the source (read-only), the preview, both, or Hex; the language can be changed in the status bar.
- **What works there**: find (Ctrl+F, F3), the occurrences bar, the preview's cursor, bookmarks, highlights and notes,
  position back / forward, next / previous block and outline entry, zoom, copy, print, day and night.
- **Its outline**: at the right of the preview, closed to a strip with its tab; click the tab to open it, the area's
  button to close it. Open or closed is kept per language: the next file of that language shows it so. Docked only.
- **Its ribbon**: preview tabs of their own (Preview; View and file), shown only in the previewer and in LexPen's
  ribbon change mode, where they are changed as any tab (New... makes an editor tab or a preview tab; each preview
  tab has its own height of one, two or three rows). The menus are not shown there.
- **Its look**: day / night as Windows, always day or always night (Settings > General > Previewer), a theme for each,
  or LexPen's; the Day / Night button switches.
- **Its place per file**: the next preview of a file opens where you were, the cursor where it was (the most recent
  200 files).
- **Edit...** (View and file > File) opens the file in LexPen as Explorer's Open would, then passes Esc to the program,
  so one that closes its preview with Esc (Foldex) does.
- **Keys**: the keys of what the previewer can do are LexPen's; every other key goes to the program it shows in, which
  uses it or not (Esc closes the preview in Foldex and Xplorer2; Outlook ignores it).

## Compare

- **Compare two files**: File > Compare files..., a tab's right-click (Compare with..., with the tab in the other
  pane, with the saved file), the folder pane's right-click on a file (with the file in the editor, with...), or
  `LexPen.exe --compare old.sql new.sql` (a file and a folder: the file against the folder's file of the same name;
  when the folder has none, a message says so). The two files side by side in the two panes, editable as usual: lines that
  differ tinted (removed, added, changed; lines are paired by how much they look alike), the changed characters
  marked, fillers keeping both sides level (also with Wrap long lines on: a wrapped line counts as high as it is
  shown), the panes scrolling together, the differences on the scroll bars.
  F7 / Shift+F7, or the arrows on the divider between the panes: the next / previous difference (a block of changed
  lines at once, or with the setting line by line); under them a button that swaps left and right. A selection on one side shows on the other over the matching lines, as a highlight
  (Editor view > Highlight: a background colour or underlined, its colour, an intensity of 0 to 200%). The bar above the panes: the count, Ignore whitespace, Ignore
  case, Align (Ctrl+F7: the two cursor lines are each other's match and the comparing goes on from there; again on
  the pair: untied), copy across (`<<` / `>>`, or Alt+Left / Alt+Right): the selected lines and the
  lines they match on the other side, with or without differences in them, or else the difference at the cursor,
  Swap, leave (the panes as before). The line strip below: the cursor line and its match one above the other, character under character, in the language's colours, spaces and tabs visible; an arrow in its gutter
  points to the pane each line is from. A window that closes while comparing (files or folders) compares again when its
  project opens, the cursors where they were; leaving the compare then gives the window as it was before it. View > Compare has it all too.
- **Compare two folders**: File > Compare folders..., a folder's right-click (Compare with folder...), or
  `LexPen.exe --compare old new`. The folder pane shows one tree of both: = equal, ~ different, ? not checked yet,
  < only on the left, > only on the right; a folder by what is inside. First by size and date, then the contents
  of the files that need it in the background (Stop ends it; a file with the same contents and another date is
  equal); with Ignore whitespace or case on, files are also compared as text. Show all or the differences only.
  A double click (or Enter) on a file compares it; on a file of one side opens it. Read-only: nothing on disk changes.
- **Compare with Git**: a right-click on a tab, or on a file or folder in the folder pane. Compare with Git (shown
  when it differs from the last commit; a tab also with unsaved edits) compares with HEAD; Compare with Git
  version... (shown when it is in git) picks HEAD, a branch, or a commit from its own history. A file: the version
  on the left, read-only ("report.md @ HEAD"), the file as it is on the right, compared as two files. A folder: the
  folder pane lists what differs from the version, from git itself: ~ changed, > added or not in git, < deleted;
  a double click on a changed file compares it, on a deleted one shows that version alone.
- **Compare from Explorer**: Settings > App > Windows Explorer adds "Select left side to compare" to Explorer's
  right-click menu for files and folders (for you only, no administrator needed; on Windows 11 under Show more
  options or Shift+right-click). After that, another file or folder has "Compare to <name>", which opens the compare
  in the project for comparing (Settings > General > Viewing: the project "Compare", made on the first compare, the
  same project as Viewing, or any project): in its window on this desktop, else its last closed window, else a new
  one. Opening a file never lands there and its windows are not restored at start. A compare started inside LexPen
  stays in its window. With LexPenShell.dll next to LexPen.exe (built when Visual Studio's C++ tools are there) the
  items follow what is selected, as Beyond Compare's do: one file or folder: Select left side and Compare to; two
  (a file and a folder too: the file against the folder's file of the same name): Compare; more: none. Then every
  LexPen item (also View, Edit, Delete .bak) comes from that extension, so they stay together, next to each other or in
  one submenu LexPen; Edit only for files, Delete .bak file only for a file that has one. The left side stays until you select another ("Select as new left side to compare"). The folder
  pane's and a tab's right-click have the same two items, with the same left side. The entries run the LexPen that
  turned the setting on; turning it off removes them.

## Files and folders

- **Characters docked**: Characters can dock in a dock area as the other panes (its tab's right-click menu, a drag,
  or drag its own window onto the LexPen window); docked it inserts into that window. Insert character opens it as
  it was last: its own window, or docked where it was. Docked, its list of blocks is hidden; the button at its top
  shows and hides it. Docked beside an editor pane's text (its tab's menu: At the left / right of the text, Under
  the text; or a drag to the pane's edge) it is that pane's own and inserts into that pane's document; each editor
  pane can have one. Insert character opens the active pane's own when it has one. The top field searches, the
  bottom field (To insert) gathers the characters Insert puts in. Docked it is a small picker: the blocks' menu, All
  chars and the size, the grid, the character's code and name; a double click or Enter inserts. Its scroll bar marks
  where each block starts.
- **Title bar colours**: the setting titleBarColours: Windows' own colours (the default) or the app theme's for every
  LexPen window's title bar, its text and the line around the window, active and not active (Windows 11).
- **Preview place**: per editor pane the preview at the right of the text, at its left, above or below it (View >
  Preview place, or a right-click on the line between text and preview); kept with the window's layout.
- **View > Panels**: every panel with a check when it is shown; choosing one shows it as it was last (it flashes a few times where it opened: docked its group, floating its
  window's title bar) or hides it. The panels in groups under a dimmed heading: Files and finding, The document,
  Editing, Macros, LexPen; then the dock areas open or closed; Reset docking. View > Document panels: Editor and Preview.
  Any panel or window an action shows (its key, a menu, the ribbon, F1) flashes the same way, also when it was open
  already.
- **Dock tab bars**: tabs that do not fit wrap over several rows or scroll in one row (setting dockTabBar); a tab
  dragged onto a head goes between the tabs where it is let go; the setting dockTabIntensity sets the contrast of the
  tab bars' colours.
- **Panes that dock**: Settings, Manage projects, Theme sets, the Macros window (Manage and a macro's window), Messages,
  Bookmarks (Edit > Bookmarks > Manage bookmarks...), Clipboards (Edit > Manage clipboards...) and Step by step dock in a dock area like
  Folder and Search (their tab's right-click menu, a drag) or float in a window of their own; each opens as it was
  last. Bookmarks and Step by step can also dock beside an editor pane's text, working on that pane's document (Step
  by step by default under the macro's text). None of them is modal.
- **Drag without docking**: with Shift or Ctrl held, a panel dragged (its tab, or its floating window by the title bar) docks
  nowhere: no place lights up, and let go it floats there, also over the LexPen window.
- **Floating panels follow the focus**: one floating Outline, Highlights, Characters, Folder, Search, Bookmarks,
  Messages, Clipboards, Macros, Columns and Keyboard shortcuts for all of LexPen; it serves the window worked in
  (not one that has that panel docked of its own, nor beside its active document), stays on top of it in its look,
  and goes on to the next window when that one closes. Macros stays with its window while a macro plays or records
  there, Search while a folder search runs there. Step by step and Settings are their window's own. Every floating
  panel has a bottom bar that says whose it is: *All projects - current project* and the project it serves now (with
  [n] when that project has more windows), *Held - playing / recording / searching* and the project while held, or
  the window's project; then the document it works on, or *All documents*. Manage projects and Theme sets say *All
  projects*. A click on the bar brings that window to the front. The bar is in the app font; Settings > App, A bottom
  bar on floating panels, turns the bars off.
- **Highlights docked**: the Highlights window docks as Characters does: in a dock area it lists the active
  document's highlights, beside an editor pane's text that pane's document's (each editor pane can have one); a click
  goes to the highlight there. The Highlights window item opens it as it was last.
- **Dock areas**: the Folder and Search panes sit in dock areas at the left, the right or the bottom of the window
  (the bottom one the full width or between the side areas). An area holds groups of tabs; splitters set the sizes.
  Drag a tab to move its pane: the place it goes lights up (a group as a tab, above or under a group, the window's
  edges, the bottom the full width or between the sides); let go elsewhere and it floats there; Esc cancels. A
  floating window dragged over its LexPen window docks where it is let go.
  A tab's right-click menu: Float in a window of its own, Dock left / right / at the bottom, Close. An area's button
  (at the side toward the editor) closes it to a strip along the edge with its panes' tabs; a tab there opens it.
  Groups stacked at a side have a roll-up button (as high as their tabs; shown again, rolled down).
  Ctrl+Shift+B opens and closes the left area; View: Dock area left / right / bottom. Kept per window, floating
  panes too (they float again when the window opens).
- **Folder pane** (Ctrl+Shift+E): browse all files in a folder, sorted by modified time, name, extension or size, up or down (folders first). The `..` row
  (Alt+Up, Backspace) goes up a folder; F2 renames the file or folder. Ctrl+Shift+E (or a click) gives it the keyboard: arrows, Home/End,
  PgUp/PgDn, Enter (Shift+Enter: new tab, Ctrl+Enter: other pane, Ctrl+Shift+Enter: new tab there), Esc back to
  the document (hidden files, dot folders and `node_modules` are skipped; **Hidden** shows the hidden and dot ones,
  `node_modules` still not), with git status markers (modified,
  added, untracked, deleted, renamed, conflict) when the folder is in a repository. File types no language pack
  knows are dimmed. Its head has drop-downs: **Sort** (its button shows the order and an arrow for the direction;
  choosing the current order again turns it round), **Filter** (Known files hides the dimmed ones, folders stay; Hidden
  folders / files; the button is marked while one is on), **Recent** (a clock: the recent folders, as File > Recent
  folders; a click makes one the root, so a folder left by Show the file in the folder pane is a click away) and
  **View** (Size: each file's size after its name).
  Right-click a file or folder to copy its absolute path, or its path relative to the open folder. Right-click >
  Float the folder pane in a window of its own: the same tree in a window of its own (another monitor too), titled
  with its folder (also from its tab's right-click menu); Back in the window (its right-click menu) or closing it puts
  it back in its place in the dock.
- **Language of a new file** (Settings > Files): the active document's, or a given language (Markdown by default;
  also used when no document is open). Saved under a name with another extension, the file takes that language.
- **File menu**: New file, Open file, Open folder, Favourite files, Favourite folders, the recently opened files
  and folders and the recently closed files (15 each, shared by all windows). An entry that no longer exists is
  dimmed; choosing it removes it.
- **Favourite files and folders**: each list in your order, shared by all windows. File > Favourite files / folders:
  the list, then Add current (the tab's file; the folder pane's base folder), Add a file / folder... (a picker) and
  Manage... (a window to put them in order, Up / Down or Ctrl+Up / Ctrl+Down, add, change by the picker, delete).
  A right-click in the folder pane adds or removes the file or folder under the mouse, the base folder included (the
  row with its full path under `..`); on a tab, its file. A favourite folder opens in the folder pane: selected when
  it is inside the folder open there, else as the pane's base folder.
- **Rename** a file or folder: F2 in the folder pane, Rename... in its right-click menu or in a tab's right-click
  menu (also in F1, without a key). The name box selects the name without its extension. Refused with a message: an
  empty name, `\ / : * ? " < > |`, a name ending in a dot or space, a name already in that folder (only a change
  of case is allowed); a file or folder Windows will not rename (in use, no rights) gives its reason. The open files
  in it, in every window, get the new path and stay as they are (unsaved edits, undo, cursor, which window edits);
  a new extension gives its language, unless you chose one. Bookmarks, highlights (a `.lph` too), ruler lines,
  chosen languages, the recent and favourite lists and the saved windows follow; so do the folder pane's root and
  its open folders. A `.bak` stays under the old name.
- **Delete** a file or folder: Delete... in the folder pane's right-click menu. It asks first, in a window of
  LexPen's own (its theme, movable) just right of and below the row; for a folder, with
  the number of files in it (below it too). A file with its own files beside it (its `.bak`, its highlights `.lph`,
  a CSV's `-metadata.json`): the question lists the file and each of those with a box, all checked; only the
  checked ones go. To the Recycle Bin; what could not go (in use, no rights) is said. An open document of it shows as deleted, as with any file
  deleted outside LexPen.
- **Revert to saved** (File menu, and a tab's right-click menu, shown only when the text differs from the file on
  disk): the file as it is on disk; Ctrl+Z gives your changes back.
- **Drafts**: a new file is kept as a draft (`%LOCALAPPDATA%\LexPen\State\Drafts\editN.md`) until saved, and comes back
  at the next start, in its own window. Closing a changed draft's tab asks "Save draft editN?" (Yes: Save As, No: the
  draft is deleted, Cancel). Closing LexPen asks for the changed files and drafts in one question (Yes, No (keep
  drafts): the drafts stay, Cancel); the setting Changed drafts when closing LexPen (Files) chooses: ask, keep them as drafts
  without asking, or delete them (no way back). Rename draft... (a draft tab's right-click, F1) gives it a name, shown in its tab (still
  italic) and offered by Save as; an extension a language knows (`query.sql`) switches it to that language.
- **Changed on disk**: an open file with unsaved changes that changes on disk gets a blue bar (Reload / Keep mine),
  a removed or renamed file a red one (Close / Save it again / Keep as draft). A file without unsaved changes
  is reloaded; when that happened out of sight, a blue banner says so until you click anywhere or press Esc.
  Files that changed while the window was not active are highlighted in the tree until opened.
- **Encodings**: UTF-8, UTF-8 with BOM, UTF-16 and ANSI files are saved the way they were read. A file that is not
  valid UTF-8 and has no BOM is ANSI (the Windows code page); a character ANSI cannot hold is refused when saving,
  Save as under another name saves it as UTF-8.
- **Backup on save**: the old file becomes `name.ext.bak` (overwritten at the next save; a setting,
  on by default). Saving goes through a temporary file that replaces the old one in one step. In the folder pane a
  file with a backup has a red dot before its name; its right-click deletes it (Delete name.ext.bak), a folder's
  deletes them all (Delete *.bak files: in the folder itself or with its subfolders). Only backups with their file
  next to them; to the Recycle Bin. Explorer's right-click menu can have the same (Options > Settings, Windows
  Explorer: Delete .bak file, Delete all .bak files), without a question.
- **Copy name to Windows clipboard**: File > Copy name to Windows clipboard (the active document), and the same
  item in a tab's right-click menu and in the folder pane's (that file or folder): Filename (without its
  extension), Filename.ext, Path (its folder; a drive or share with its `\`), Path and filename.ext, Relative path,
  Relative path and filename.ext (relative to the folder pane's root; outside it, as they are). On a folder it says
  Foldername. Greyed out on a draft never saved. Each is the action `file.copy` with its part (`name`, `nameExt`,
  `dir`, `full`, `relDir`, `relFull`), so a key in keys.json and macros can use it.
- **Code files**: JSON, YAML, PowerShell and C# (`.json`, `.yaml`, `.yml`, `.ps1`, `.psm1`, `.psd1`, `.cs`) are
  shown and edited with syntax highlighting. Other text files open as plain text; binary files open in Hex. A file
  larger than the setting openMaxSize (Settings > Files > Ask before opening a file larger than; 10 MB, 0: never
  asks) asks first whether to open it.
- **View and Edit in LexPen** (Settings > App > Windows Explorer): Explorer's right-click menu gets "View in
  LexPen" (files and folders) and "Edit in LexPen" (files), together between two lines or in a "LexPen" submenu.
  View opens the file in the project for viewing ("View" by default, a setting chooses another), in the preview
  (read-only with the setting viewReadOnly); a folder opens in its Folder pane. It is a normal project: what you
  change there is kept for the next view; Reset to view layout (Settings > General > Viewing) gives it one pane in
  the preview again. Edit opens the file in the editor, as opening a file does otherwise, never in the project for
  viewing. File types... (the same settings group) chooses which extensions a double-click opens in LexPen, to edit
  or to view.

## Tabs, panes, windows and projects

- **Tabs and two panes**: every file opens in a tab. Ctrl+click a file in the tree, drag a tab or file onto the
  other half of the window, or right-click a tab > **Move to other pane** to show two files next to each other.
  The divider can be dragged; **Side by side / Above each other** (or right-click the divider) switches the split.
  The active pane has a blue (day) or yellow (night) border. Clicking a file in the tree shows it in the current
  tab (in a new tab when the current one is changed or a draft); Shift+click opens a new tab, Ctrl+click shows it
  in the other pane, Ctrl+Shift+click opens a new tab there.
  The same file can be open in both panes, both editing it (a split): View > **Split into the other pane**
  (Ctrl+Alt+S) opens it there at the same place, with its own cursor and scroll position. Drag a
  tab along the tab bar to reorder it. Right-click a tab for Close, Close all tabs before this tab, after this tab,
  except this tab;
  View > **Tab bar**: one row that scrolls, one row with a menu for the tabs out of view, or several rows.
  The arrows button at the left of each tab bar shows the pane's file in the folder pane (opening its folder
  when it lies outside the open one), as Visual Studio's Sync with active document.
- **Pinned tabs** (right-click a tab > Pin tab): a pin before the name, first in the tab bar. Closing it alone asks
  first; closing several (before, after or except a tab, Close all tabs: the tab menu, the tab bar's own menu and File
  menu; one pane) and closing a pane leave it open. Shown (Settings > Tabs > Pinned tabs, also in the right-click):
  among the others; in one tab "Pinned (n)" whose click lists them in their tab colours (one of them shown: "Pinned
  (n)-name" in its colours; its right-click that document's tab menu; a tab dropped on it pinned, one dragged out of the
  list unpinned); or on a row of their own above the others (a tab dropped there pinned, on the other row unpinned).
  Closing the second pane, or a window while another window of its project stays open, moves pinned tabs to
  the main pane / that window (a setting, on by default). A pinned tab never takes another file: a file from the Folder
  pane or a search result, or a link followed, opens in a new tab beside it. Kept in the session.
- **Read-only tabs** (right-click a tab > Read-only): the tab cannot change the file; switching it off is
  refused while another tab or window edits the file. A file with the Windows read-only attribute opens
  read-only. A padlock before the name shows it (underlined: set by you); the tooltip says why.
- **Scroll together**: the button on the divider (View > Scroll both panes together) scrolls both panes together, by
  source line: preview with preview, editor with editor. As they are aligned when you turn it on: scrolling one
  pane some lines scrolls the other the same lines; a pane at its end stops there. Alt + mouse wheel scrolls one pane
  alone (the new distance is kept); the Level button under it (View > Level the panes) puts the other pane on the
  same line number. Options > Settings, Tabs, **Align scrolling by**: keeping the line distance, or the same line
  number (always; no Level button). Kept in the window's session. Not while comparing two files: the compare keeps
  the panes level itself, and the arrows to the differences take the buttons' place.
- **One instance, more windows**: opening a file while LexPen runs adds it as a tab to the most recently used
  window on the virtual desktop you are on; with no LexPen window there, a window opens there with the project
  whose window was closed last on that desktop (or a new project). Hold **Shift**
  while starting it, or pass `-n` (`--new-window`), to get a new window instead. Several paths at once: every
  folder gets a window, files go to the window of the folder they are in. A tab can move to another window
  (right-click a tab, or drag it out of the window). All windows look the same. A file open in two windows can
  only be edited in the first one.
- **Projects** (the Projects menu, or the project's name at the left of the bottom bar): every window belongs to a
  project, with a number and a name you can give it; a project can have several windows. Every window keeps its
  folder, tabs, panes, cursor, place and virtual desktop, saved continuously (a crash or reboot loses at most the
  last second). Starting LexPen on a desktop opens the project closed last on that desktop; after a log-off,
  shutdown or crash every window that was open comes back, on its own desktop. The menu lists
  every project (checked: open) with its windows: open a project (all its windows) or one window, a new window in
  a project, a new project (a new empty window), rename this project, move this window to another or a new
  project. A window without documents that opens another project (or another project's window) from the menu
  closes, as closed by hand. A window closed by hand while another window of its project stays open is forgotten; the last window of
  a project closes the project (it stays in the menu, to open again). A project you did not name is dropped when
  none of its windows has files left (or always, with Keep unnamed projects off); a named one stays until you
  delete it. A new window joins the project of the last window used on its desktop, or starts a new one
  (Options > Settings > General > Windows).
- **Window layout**: what a window shows (the sidebar, the outline, the panes and their sizes, the ruler, the bars)
  is kept per window, with its session, so per project. A new window copies the layout of its project's last window;
  a new project starts from the default layout. View > Layout > Save as default makes this window's layout the
  default, Reset to default goes back to it (its tabs and folder stay), and Use layout of gives it the layout of
  another open window, or of a project with no window open (Undo in the message). Every row in the settings window
  has a coloured line on its left that says where the setting lives: global, this window, the theme set or this
  screen; the legend filters on it. Each main window has a settings window of its own.

## Languages and themes

- **Languages**: 
  - a language pack per language (`defaults\languages\<name>\language.yaml`, `bar.yaml`, icons):
  markdown, plain text, C#, JSON, YAML, PowerShell, XML, JavaScript, SQL, Delphi / Pascal, KQL (Azure's Kusto
  queries: `.kql`, `.csl`, a ```` ```kql ```` or ```` ```kusto ```` fence in markdown), and from the UltraEdit
  word files AutoHotkey, Sybase ASA SQL, Batch, C / C++, CSS, HTML, Java, Perl, PHP, Python, Ruby, Shell,
  VBScript and Visual Basic ship.  
  - A language inside a language: 
    blocks of whole lines between marker lines (ASA's JSON API block, markdown fences coloured by their pack, HTML's script / style / php), and lines you give a language yourself (select them, then the language in the bottom bar); 
    inside, the inner language's colours, comments, indent and bar (over the top row), and a tinted gutter. A debug build reads them (and the themes) from the project's `defaults` and picks up a change at once. 
    A pack gives the extensions, how the file opens, the colouring (a built-in mode, or word lists and patterns as SQL and Pascal), comments, the outline (procedures, classes, ...), actions and snippets and the buttons above the editor,
    and its editing keys (`editing`): lists Enter continues, Tab anywhere in a list item, | tables, Shift+Enter's text, the indent after a line opening a block (markdown, YAML, Python ship with it; Enter in a line's indentation pushes the line down as it is in every language). 
    The preview of a code file is coloured as the editor (not above Settings > Preview > "A code file larger than this
    is not coloured in the preview", 2 MB; 0: no limit), its lines in blocks the browser lays out only when in view, so a large file shows in about half a second and a tab switch back to it does not lay it out again; a
    large one (over 1 MB) shows "Rendering preview..." while it is built, and switching its preview off (or to another
    tab) stops the build. A code file larger than Settings > Preview > "A code file larger than this opens without its
    preview" (3 MB; 0: no limit) opens in the editor only; the Preview switch shows the preview, View in LexPen too. 
    The language in the bottom bar is a selector (also View > Language...); the choice is kept per file.
  - Your own packs go in `%LOCALAPPDATA%\LexPen\languages\` (start from `defaults\languages\_template`; the guide: `defaults\languages\README.md`; a folder with a shipped name replaces it) and apply at once; mistakes show in the settings window. 
  - How a file opens: per language, the pack's choice unless you set it (settings window, General > Open in).
- **Themes**: Light, Dark, Black (OLED); Dark ocean, forest, wine, parchment, sand, moonlight and pistachio, Dark Ink and aged paper (blue/yellow: the blue of Dark ocean, its selection too, the yellow lines and highlights of Dark parchment); Light sky, seafoam, blossom, parchment, sand, lichen and pistachio ship in `defaults\themes`.
  your own go in `%LOCALAPPDATA%\LexPen\themes\` (a file with the same name replaces a shipped one) and apply at once.
  LexPen follows Windows' light / dark mode (a setting, on), with a theme chosen for each mode; Day / night
  switches until Windows changes mode. 
  The app, the editor and the preview each have a theme per mode: the editor's and the preview's are the app's unless you choose one (Settings > Editor view, Preview), say a parchment editor between sand bars and an ocean preview. Light and Dark (`light.json`, `dark.json`) set every colour; any other theme names any theme as
  its base and lists only what differs: `{ "name": "Lighter ocean", "description": "a softer blue", "base": "dark-ocean", "colors": { "bg": "#1d2533" } }` (its own colours, then Dark ocean's, then Dark's). The description is the theme's character: the settings show "Lighter ocean: a softer blue". Renamed shipped themes (bluish, greenish, reddish, yellowish and their light and dark ones) are still found by their old file name in settings.json, as a base and in a language's `byTheme`;
  a file of yours with an old name no longer replaces a shipped theme, it is a theme of its own. A theme is not light or dark itself: the mode it is chosen for is (title bar, scrollbars, diagrams, a language's `byTheme: { dark }`). A colour nothing in the chain sets comes
  from the fallbacks in app.css. Colour names: `bg`, `bgSide`, `bgBar`, `bgBarDim`, `bgCode`, `fg`, `fgDim`, `border`, `accent`,
  `hover`, `active`, `select`, `inlineCode` (the box behind code within a line of text), `inlineCodeFg` (its text), `highlight` (a highlighted part of the text: a dark yellow on light, on dark a yellow as
  bright as the text's contrast allows, a bright yellow on a medium background or where the selection is yellowish), `paneActive`; code: `keyword`, `string`, `comment`, `number`, `title`, `attr`;
  alerts: `note`, `tip`, `important`, `warning`, `caution`; markers: `gitModified`, `gitAdded`, `gitUntracked`,
  `gitDeleted`, `barChanged`, `barRemoved`; find: `findHit`, `findCurrent`, `findCurrentFg`, `findBox`; occurrences: `occurrenceHit`, `occurrenceBox` (in every shipped theme: `occurrenceHit` its `highlight` 35% toward its background `bg`, so the text on it stays clear); a bookmark's number: `bookmarkFg` (on light themes white, on dark ones the theme's own `bg`, readable on the accent); the pair at the cursor: `bracketMatch`, `bracketNoMatch`; indent guides (rainbow, per level): `guide1` to `guide6`; shown spaces, tabs and line ends: `whitespace`; the gutter beside lines of another language: `gutterBgEmbedded`; the settings window's line per row, by what a setting belongs to: `layerGlobal`, `layerWindow`, `layerSet`, `layerScreen`. Values:
  `#rrggbb`, `#rgb` or `rgba(r, g, b, a)`. Mistakes show in the settings window.
- **Theme colours** (Tools > Theme colours...): every colour of a theme chosen at the top, one row each: its name,
  what it is for, where it comes from (the selected theme, the base that sets it, or LexPen's default; the theme's own rows
  stand out), its value as hex, rgb and hsl, and samples as text, line and block on that theme's background. Under
  it, behind a divider you can drag, an example: a small LexPen in that theme only (bars, folder list with the git
  colours, tabs, the editor with a highlight, a selection, find hits, brackets, indent guides and the language
  colours, a preview with its alerts, the settings' layer lines), every colour named where it is used. Also the tab
  colours, marked as not part of the theme: each rule of `tab-colours.json` with its day or night style (the
  selected theme's mode), as a row and as tabs in the example's tab bars, normal and active.
- **Theme sets**: a named combination of the themes (app, editor, preview, sneak preview; per mode) and the
  colours and intensities of highlights, guides and inline code, so projects look apart at a glance. Every window
  shows one: its project's own set, else the default set of its virtual desktop, else the app's. The look in
  settings.json is itself the set "Default". The bottom bar ("Theme set: ...") and a bar in the settings window
  pick the set for the project; a colour changed is stored at once in the set shown, with an Undo. Manage theme
  sets... makes, duplicates, renames and deletes sets, and chooses one for this project, this desktop or the app.
- **Day / night theme** (View menu), remembered together with the window position.

## Macros

- **Record and play** (View > Macros): Record (Ctrl+Shift+M; a Stop recording button shows in the menu bar)
  writes what you do as a macro of its own, Macro 1, Macro 2, ... (the lowest free number): typing, the editor's
  keys (with Shift: selecting), clicks, finds (also typed in the find bar; pasted text as the clipboard, `$$clipboard`)
  and replaces, actions from keys and menus, a switch to another document. Play (Ctrl+M) plays the macro played or
  recorded last, its name in the menu; also X times or to the end of the file. One undo step per document undoes a
  whole play; Esc stops one.
- **A macro is a small script** in a LexPen tab (`.lpm`): one step per line, each an action (any key or menu item)
  or a statement: `if` / `elseif` / `else`, `switch`, labels with `goto` and `gosub`, variables (numbers keep their
  formatting: `012` + 2 is `014`; types `:int`, `:float`, `:text` with their separators), procedures and functions
  of your own, shared between macros with `use`. System variables (`$$found`, `$$eof`, `$$lineText`, `$$wrap`, ...)
  tell what happened and where the cursor is; every switch has its on and off (`wrap.on`, `wrap.off`). `show`,
  `new` and `show recent` move between documents, to collect text in one from another. A line ending in `\` goes on
  on the next.
- **Stored by name** in `macros\` of the data folder, each until you delete it. A name may hold any character
  (`Totals: 2026/Q1`): what a file name cannot hold is written as `%XX` in the file name, and the tab shows the name
  as typed (`Totals: 2026/Q1.lpm`; renamed from the Macros window, not the tab). New and give name keep their dialog
  open with the reason when a name cannot be (empty, or taken). A click on one in View > Macros
  opens its window (not modal: the editor goes on working), its buttons on one row: Play (once, X times, to the end
  of the file, step by step), Edit (continue recording: recorded steps added to its end; edit; give name; key, in
  your keys.json) and Delete. Manage... is the same window with the list of macros, and New (macro, recording).
  Close is its window's X (floating) or its tab's menu (docked). F1 lists them, and a macro's
  key plays it directly.
- **A macro's note**: its `##` lines at the top (before the first step; `#` comments between them passed over) are
  its note, simple Markdown, shown under the list in Macros (a bar above it drags its height, kept) or in a macro's
  own window; read again when the macro is chosen or saved. A macro without one says how to add it.
- **The macro editor**: a bar with Action..., Statement... (a whole block, the cursor at its first gap) and
  Variable..., Check, Run and Step; completion of actions, statements and `$$` names; mistakes underlined while
  you type (a missing `endif`, an unknown system variable), their line numbers marked; the hint of a word under the
  mouse; F1 on a word opens its entry in the language reference (?). A macro played from its own tab works on the
  document in the other pane.
- **Step by step** (F10): the macro's line marked, a panel under it with its variables and the system ones; Step
  into (F11) goes into a gosub or a call, Continue (F5) runs to a breakpoint (a click on a line number, F9), Stop
  (Shift+F5). While paused the macro's tab is the program: what you edit runs from the next Step on, the variables
  kept (an edit with a mistake: it stays paused and says so). Set next line (Ctrl+Shift+F10) makes the cursor's line
  the next to run, to try a line again, inside the procedure or function it is paused in. A macro that runs on
  without the text or the cursor changing asks whether to stop it.

## Settings, keys and menus

- **The first click on a window that is not in front** only brings it to the front: it does not move the cursor,
  select or press a button there (the title bar works at once); a double click to bring it back does not act either. Options > Settings, App: Ignore the first click on a
  window that is not in front (on by default).
- **Settings window** (Options > Settings): a tab per group (General, Files, Editor, Preview, Tabs, Find, App, Keys,
  Languages; Ctrl+Tab / Ctrl+PgDn between them; a tab's rows are made when it is first shown); a search shows the
  matches of the tab shown; the tabs with a match stand out (while typing, a tab without one moves to the first
  tab with one); closed and opened again (its window or docked) it has the same search, tab and place in the list;
  a change
  applies at once in every LexPen window, Reset goes back to the default. Your `settings.json` in
  `%LOCALAPPDATA%\LexPen` holds only what you changed (the defaults with a comment each: `defaults\settings.json`);
  edit it by hand or copy it to another PC, a change in it applies at once. Problems in it show in the window.
- **Keys you can change**: every key runs an action, and every menu item is an action. `defaults\keys.json` is the
  default set; a `keys.json` in `%LOCALAPPDATA%\LexPen` overrides it key by key (`"Ctrl+T": null` takes a key
  away). Chords like `Ctrl+K, K`: the first key waits in the bottom bar for the second. A move (section,
  bookmark) selects when Shift is added to its key. An action is named for what it acts on, then a dot and what it
  does: `wrap.toggle` switches, `wrap.on` / `wrap.off` (or `ruler.show` / `ruler.hide`) set, and an action with
  choices sets the one given (`tabBar.set rows`). Old names in your keys.json (`wrap`, `rulerOn`, `tabBar`, ...) are
  renamed in it at start.
- **F1**: every action with its key (columns Keys, Command, Action, their names on top while the list scrolls),
  grouped and searchable (on key, title, hint or action name). Enter runs the
  selected one, so F1 is also a command palette and the way to actions without a key. Your own keys are marked;
  a default you replaced is shown struck through. A section's header stands out and scrolls away with its rows; the
  Keys column's name then shows the section the list is in. Each section has a mark on the scrollbar and Go to
  section jumps to one. Not modal: a pane of its own, floating the first time, dockable as the
  other panes (View > Panels); it stays open after a command, which runs on the active document (the keyboard goes
  back there). Esc clears the search, then closes it.
- **Menus**: File, Edit, Format, View and Options in the toolbar row. Every item shows its key; Alt+letter opens a
  menu, the arrow keys move, Enter runs, Esc closes one level, an underlined letter runs its item. The focus stays
  in the editor, so a menu item works on the cursor and the selection there.
- **The ribbon** (View > Ribbon; Settings, Editor view > Menu and ribbon): tabs File, Home, Arrange, Review, View
  and Tools of named groups of buttons, large or small (up to three stacked), each an action with its icon (drawn in
  the text colour, so every theme colours it), its state (on, off, greyed out) and its key in the tooltip. Command
  bar: the menus, the ribbon (its tab names in the menus' place, the rest of the top bar as it was) or both (the tab
  names under the menus); per window. With the ribbon only, Alt shows key tips (a letter opens a tab, then runs a
  button) or the menus (Alt opens). Each group's bottom corners hold an action (Clipboards, Occurrences field,
  Bookmarks, Sort, Highlights, Macros). Paste, Copy and Cut have an arrow with the clipboards (Paste: Active
  clipboard, Clear clipboard); Paste shows the active clipboard's number. Labels longer than Longest button label
  are cut off with "..."; group names on or off. Too narrow: the groups that do not fit go under ">>".
  A button or corner whose action shows a window with a list (Manage clipboards..., Manage bookmarks..., Highlights
  window, Manage macros...) can open that list under it instead (right-click > Opens: Drop-down; a small arrow down
  on a corner); Clipboard, Bookmarks and Highlights have the window in the left corner and the drop-down in the right.
  The File tab: File (with Recent and Favourites, the files, as drop-downs), Print, Folder (with its recent and
  favourite folders) and Document tabs (with Recently closed).
  Its height: drag the strip under the group names (lower: the spacing first, then the text down to 3/4; from 90 to
  50 px for the three rows; a double click: the full height). Shown always or only when wanted (Settings: Show the
  ribbon, Ctrl+F1, the button at its right end, or dragging the strip up past its lowest): then only its tab names
  stay, and a click on one, a drag down from them or Alt (the ribbon only) slides it down over the document, which
  does not move; it slides away after a button, on Esc or a click elsewhere. Per window.
- **Your ribbon**: change it in its change mode (the ribbon's right-click > Change the ribbon, or the button in F1;
  Done or Esc ends it): drag commands from F1 onto it (an action, or one of its variants: Paste from clipboard 3),
  move buttons, groups (by their grip) and tabs, drop an action on a group's corner, drag anything off to remove it,
  "New..." for a tab or a group, right-click for size, stacking, label, key tip, parameter, divider; Ctrl+Z undoes.
  A label can have a line break of its own (Shift+Enter when renaming): a large button shows it.
  Customize... does the same by list. Your `ribbon.json` in `%LOCALAPPDATA%\LexPen` (the shipped one:
  `defaults\ribbon.json`); Reset goes back to the shipped ribbon.
- **Questions** come in LexPen's own window: in the app theme of the window that asks (its colours, the app font),
  movable, with a sign for what it is (information, question, warning, error), the default button in the accent
  (Enter), Esc for Cancel. Choices as a list of command links (a name, a note under it), radio buttons or
  checkboxes; a long list behind Show details. A question is asked over the window it comes from (Close projects:
  over Manage projects), else over the window last worked in. Only the file open and save dialogs, and a few
  messages when there is no window to ask in, are Windows' own.

## Under the hood

- **Stalls**: every LexPen window shares one process, and its window thread: a long job of one window makes the
  others wait too. Reading and writing files, git, large answers and the folder watchers' events (a build or a sync
  can raise thousands) run beside that thread. When it is still late
  by more than half a second, `stalls.log` in the data folder's `State` says when, how long and what it was doing (a
  script of a page that ran long is noted there too); it is open only for the moment a line is written, and can be
  read meanwhile. The turning sign at the right of the bottom bar stands still
  only while the page itself is stuck.

See [demo.md](../demo.md) for a document that exercises every supported element.
