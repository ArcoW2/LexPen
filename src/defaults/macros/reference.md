# The macro language

A macro is a small script: one step per line. A step is a LexPen action (every key and menu item is one), or a
statement below. `#` starts a comment. A `\` at the end of a line (not in text or a comment) goes on on the next
line: one step over several lines. Macros are kept in `macros\` of the data folder, one `.lpm` file each
(View > Macros > Manage). In the macro editor the bar has Action..., Statement... and Variable... to insert one,
Check to list the mistakes, Run, Step and Reference (this page); Ctrl+Space completes, F1 shows this page (on a word: its entry).

## The note

Every macro should have a note: what it does, what it needs. Its `##` lines at the top, before the first step, are
the note; the Macros window shows it under the list when the macro is chosen. Each line loses its `##` and one space
after it; the rest is simple Markdown: `**bold**`, `*italic*`, `` `code` ``, lists, links (a web link opens in the
browser), an empty `##` line between paragraphs. `#` comments and empty lines between the `##` lines are passed over;
to the macro `##` is a comment as any other.

```
## Lists every bank connection of the Admin API result as a CSV table.
##
## - Needs the **Get list connections** JSON in the active tab
## - `createdAt` is shown in local time
# (a private remark, not in the note)
use "Library JSON"
```

## Text

Between double quotes. Inside: `\"` is a quote, `\\` a backslash, `\n` a line break, `\t` a tab; any other `\x` is a
mistake. `type "say \"hi\""` types `say "hi"`.

## Numbers

A text that is a number (an optional sign, digits, an optional `.` and digits) also calculates with `+ - * /`, and
the result keeps the formatting of the number it started from: `"012" + 2` is `014`, `"1.50" + 1` is `2.50`.
An empty text (a variable nothing gave a value yet) counts as 0. `&` always joins as text: `1 & 2` is `12`.
A text that is not a number in a calculation is an error.

## Types

A type after a variable, on its first `set` or `copy`, kept from then on:

- `$n:int` a whole number; `$n:int(".")` with `.` between the thousands (`1.234`).
- `$x:float` a number with decimals (`.`); `$x:float(",")` with `,` as the decimal separator;
  `$x:float(".", ",")` thousands then decimal separator (`1.234,50`). The result is written the same way.
- `$t:text` stays text: `+` on it is an error.

## Variables

`$name` is the macro's own; it reads as empty text until something gives it a value.

### set

`set $name = <value>`: `set $total = $a + $b`, `set $line = $text & " (" & $n & ")"`.

### inc

`inc $n` adds 1, `dec $n` takes 1 off (the formatting kept: `007` becomes `008`).

### dec

See inc.

### append

`append $list $item` adds an item to a list: `", "` between the items, none before the first.
`append $list $item "; "` with another separator.

### copy

`copy $name` puts the selection into a variable.

Not the action `copyClip` (Copy, Ctrl+C), which copies to a clipboard; `$$clipboard` reads the active clipboard.

### paste

`paste $name` puts a variable at the cursor, as `type`.

Not the action `pasteClip` (Paste, Ctrl+V), which pastes from a clipboard; `paste $$clipboard` puts the clipboard's text.

## System variables

Prefixed with `$$`; a macro cannot set them, and they are set again after every step.

| Name | What |
|---|---|
| `$$found` | The last find or replace found something |
| `$$error` | The last step failed (with `onerror continue`) |
| `$$errorText` | Why it failed |
| `$$bof` / `$$eof` | The cursor is at the start / the end of the file |
| `$$line`, `$$column` | Where the cursor is (from 1) |
| `$$lineText`, `$$word`, `$$selection` | The cursor's line, the word there, the selection |
| `$$document`, `$$path` | The tab's name, its file |
| `$$lines` | The document's line count |
| `$$language`, `$$part` | The document's language, the language of the part the cursor is in (an embedded part) |
| `$$pane` | 1 or 2 |
| `$$clipboard` | The text on the active clipboard, as Paste would put it (a recorded find of pasted text uses it: `find $$clipboard`) |
| `$$wrap`, `$$outline`, ... | A switch: true when it is on (every switch with on / off actions) |

## Steps

Some steps look like an action (a menu item, a button, a key). The action does what the click does, with no
values; the step takes values and does more. The note under such a step names the action, so you know which to use.

### type

`type <value>` types at the cursor (every cursor): `type "-- "`, `type $a & ", " & $b`.

### moveto

`moveto 120, 5` (line, column), `moveto column 5`, relative with a sign: `moveto +3, 0`, `moveto 0, -2`,
`moveto column +4`; `moveto start`, `moveto end` (of the file), `moveto column end` (of the line).

Action: `goToLine` (Go to line), which asks for the line. `moveto` has the place in the macro itself.

### find

`find "text" case word regex back`: from the cursor (back: before it), the match selected; never round past the end.
With `notfound stop` (the default) a find that finds nothing ends the macro.

Actions: `findNext`, `findPrevious` (F3, Shift+F3) go on with what is in the find bar. `find` has its own text and
switches, and sets `$$found`.

### replace

`replace "a" "b"`: the match selected (after a find), else the next one; `replace "a" "b" all`: every one in the
file. The same switches as find; `^p` and the other codes of the find bar work in both.

Action: `replaceAll` (Replace all) works with what is in the find bar. `replace` has its own texts and switches.

### new

`new "Collection"` opens a new document with that name; it fails when one of that name is open.
`new "Collection" number` does not fail then: it takes the first free name of `Collection (1)`, `Collection (2)`, ...
(before an extension: `Report (1).csv`), as Explorer does. `$$document` gives the name it got.

Action: `newFile` (New file), the button: a draft with the next draft name (Draft 1, Draft 2, ...), no values. Use
`new` to give the document a name you can `show` later; an extension in the name sets its language (`new "out.csv"`).

### show

`show "name"` goes to the open tab of that name (or path), in whichever pane; `show recent` back to the previous one.

Actions: `previousActive`, `previousTab`, `nextTab` go by order, not by name.

### open

`open "path"` opens a file (a path relative to the document's folder).

Action: `openFile` (Open file...), which asks for the file. `open` has the path in the macro itself.

### notfound

`notfound stop` (the default) or `notfound continue` (the macro goes on; `$$found` is false).

### onerror

`onerror stop` (the default: the error is shown with its line) or `onerror continue` (`$$error` true).

### screen

`screen on` (follows every step), `screen off` (only at the end: fast), `screen every 2` (every 2 seconds).

### stop

Ends the macro. `stop "Done: " & $count & " items"` ends it with that text as its message at the end, instead of
"... ran.".

## Messages

### message

`message "Nothing found"` shows a text at the bottom of the window, as LexPen's own messages (also in the Messages
pane). The macro goes on at once. While the macro runs, each message goes under the ones before it, the message at
the end too (the last ones shown).

### messagebox

`messagebox "Done: " & $n & " changes"` shows a text in a box with OK, on top of the window. The macro waits until it
is closed (OK, Enter or Esc).

### ask

`ask $answer "Replace all?" "Yes" "No" "Cancel"` shows a text in a box with these buttons, the first the default
(Enter). The name of the button used goes into `$answer`, as written; closed without a button: `""`. Each button has a
key: its first free letter, underlined. Without buttons, `ask` is a `messagebox` and `$answer` gets `"OK"`.

The text and each button are one value, or values joined with `&`; a longer expression goes between brackets.

```
ask $go "Replace " & $n & " times?" "Yes" "No"
if $go <> "Yes" then stop
```

## Conditions

### if

On one line: `if not $$found then goto :done`. As a block, nothing after `then`:

```
if $$language = "sql" then
  type "-- "
elseif $$language = "markdown" then
  type "- "
else
  stop
endif
```

Comparisons: `=`, `<>`, `<`, `>`, `<=`, `>=` (as numbers when both are), `contains`, `starts`, `ends`,
`matches "regex"`; with `and`, `or`, `not`, and `( )`. `opened "name"`: a document of that name is open.

### switch

```
switch $$language
  case "markdown", "plaintext"
    type "- "
  case > 10
    stop
  else
    type "-- "
endswitch
```

The first case that matches runs; no fall-through.

## Jumps

### goto

`:label` on a line of its own; `goto :label` jumps there. Without the colon it is a mistake: `moveto` moves the
cursor.

### gosub

`gosub :label` jumps there; `return` comes back after the gosub.

## Procedures and functions

### procedure

```
procedure addLine($text, $count:int)
  set $line = $text & " (" & $count & ")"
  show "Collection"
  moveto end
  type $line & "\n"
  show recent
endprocedure

addLine $$lineText 3
```

A procedure is used as an action: its arguments after its name, each a value, a variable or `( ... )`.

### function

```
function padded($n:int, $width:int)
  set $s = $n & ""
  :more
    if len($s) < $width then
      set $s = "0" & $s
      goto :more
    endif
  return $s
endfunction

type padded($$line, 4)
```

A function gives a value with `return <value>` and is used where a variable can be.

### global

Inside a procedure or function its variables are its own. `global $list` uses the macro's `$list` instead;
a parameter `ref $list` is the caller's variable itself.

### use

`use "common"` makes the procedures and functions of the macro `common` available.

## Built-in functions

`len($s)`, `upper($s)`, `lower($s)`, `trim($s)`, `left($s, n)`, `right($s, n)`, `mid($s, from, n)`,
`pos($find, $s)`, `replace($s, $from, $to)`, `replaceRegex($s, $pattern, $to)`, `localTime($s)`.

`localTime` gives a date and time with its zone (`Z` for UTC, or `+02:00`) in this computer's time zone, summer time
included: `localTime("2024-05-01T12:34:56.789Z")` is `2024-05-01 14:34:56` in the Netherlands. A text without a zone
(local already) or no date comes back as it is. Up to the minute: `left(localTime($t), 16)`.

`replaceRegex` replaces every match of a regular expression (as `find ... regex`); case counts. `$1` in `$to` is
what the first group in `( )` matched, `$2` the second:

```
set $url = replaceRegex($url, "/authorisations/([0-9a-fA-F]{3})[0-9a-fA-F-]{26,30}([0-9a-fA-F]{3})", "/authorisations/$1...$2")
# /authorisations/3fa85f64-5717-4562-b3fc-2c963f66afa6 -> /authorisations/3fa...fa6
```

A backslash in the pattern is written twice in a text: `"\\d+"` is `\d+`.

JSON in a variable: `jsonGet($s, path)`, `jsonRemove($s, path)`, `jsonType($s, path)`, `jsonAppend($s, path, value)`,
`jsonPrepend($s, path, value)`, `jsonGetArrayCount($s, path)`, `jsonPlaceArrayCount($s, path, prefix, suffix)`. A path is keys and list
numbers between dots, a list counted from 0: `"data.iban"`, `"items.0.amount"`. A key that meets a list goes into
every record of that list. A `*` is any depth, none included: `"*._links"` is every `_links`, at the top and inside
anything; `"data.*.iban"` every `iban` in `data`. A text that is not JSON stops the macro with an error.

`jsonGet` gives the value at the path: a text without its quotes, a number, `true`, `null`, or an object or list as
JSON. Nothing there gives `""`.

```
set $iban = jsonGet($responseBody, "data.iban")
set $first = jsonGet($responseBody, "items.0.amount")
```

When the path goes into the records of a list, `jsonGet` gives every value found with its full path, as JSON:

```
set $all = jsonGet($responseBody, "items.amount")
# [["items.0.amount", 12.5], ["items.1.amount", 8], ["items.2.amount", 3.1]]
```

A record without the key is not in it. Through a list in a list the full path has both numbers:
`"orders.lines.price"` gives `["orders.0.lines.1.price", ...]`.

One record at a time, with a number:

```
set $i = 0
:next
set $amount = jsonGet($responseBody, "items." & $i & ".amount")
if $amount = "" then goto :done
type $amount & "\n"
inc $i
goto :next
:done
```

`jsonType` says what `jsonGet` gives for the same path: `string`, `number`, `boolean`, `null`, `object`, `array`;
`list` for the full paths with values of records; `""` when nothing is there.

```
if jsonType($responseBody, "items.0") <> "object" then message "no records"
```

`jsonRemove` gives the JSON without the key at the path and everything under it; a path into a list removes it from
every record, a list number removes that one item. Nothing there gives the text as it was.

```
set $result = jsonRemove($responseBody, "_links")
# only _links at the top; data._links stays
set $result = jsonRemove($responseBody, "data._links")
set $result = jsonRemove($responseBody, "items._links")
# _links out of each record of items
set $result = jsonRemove($responseBody, "items.0")
# the first record out of items
set $result = jsonRemove($responseBody, "*._links")
# every _links, wherever it is
```

`jsonAppend($s, path, value)` adds at the bottom, `jsonPrepend($s, path, value)` at the top. The path's last key is
added to the object before it; a key already there gets the new value and moves. A path through a list adds the key
to every record. A path that is a list adds the value as an item of the list. A value starting with `{` or `[` is
added as JSON, any other as a text. No object to add the key to stops the macro with an error.

```
set $j = jsonAppend($j, "status", "checked")
# "status": "checked" as the last key at the top
set $j = jsonPrepend($j, "items.0.tag", "first")
# "tag": "first" as the first key of the first record
set $j = jsonAppend($j, "items.seen", "yes")
# "seen": "yes" at the bottom of every record of items
set $j = jsonAppend($j, "items", "{\"amount\": 1}")
# a record at the end of items; jsonPrepend puts it first
```

The JSON comes back indented by 2 spaces. A number is written as JavaScript writes it: `1.50` becomes `1.5`, and a
whole number above 9007199254740991 loses its last digits (keep such ids as text in the JSON). A key with a dot in
its name cannot be reached.

`jsonGetArrayCount($s, path)` gives the number of items of the list at the path; through the records of a list or
with a `*`, of every list found together. `""` when there is no list.

```
set $n = jsonGetArrayCount($responseBody, "transactions.booked")
# 123
set $fees = jsonGetArrayCount($responseBody, "transactions.booked.transactionFees")
# the fees of every booked transaction together
```

`jsonPlaceArrayCount($s, path, prefix, suffix)` puts the number of items of the list at the path right before it, as
the key prefix + the list's key + suffix (a number). Through the records of a list or with a `*`: before every list
found, each in its own object. A count already there gets the new number and moves. No list there gives the text as
it was.

```
set $j = jsonPlaceArrayCount($j, "transactions.booked", "_", "_count")
# "_booked_count": 123 right before "booked"
set $j = jsonPlaceArrayCount($j, "*.transactionFees", "_", "_count")
# "_transactionFees_count" before every transactionFees, wherever it is
```

## Actions

Any LexPen action by its name with its values, as in keys.json: `bookmarkStore 3`, `selectLine`, `upperCase`.
A recorded move with Shift ends in `extend`. The editor's own keys are `editorKey "Down"`, `editorKey "Shift-End"`.
Several keys go in one line, in turn, and `*n` presses a key n times:
`editorKey "Ctrl-Right" "Right*3" "Shift-End" "Shift-Left*2"`. A key that is not one stops the line before any key
is pressed. A recording writes keys pressed one after the other in this way: one line until something else happens.
`setLanguage "csv"` sets the language of the active document, as a choice in the bottom bar's list: by the language's
name, id or another name it is known by, case ignored (`"CSV"`, `"tsql"`); `$$language` then reads it.

## CSV

How the active document is read as CSV, set as Columns... sets it; it must be read as CSV first (`setLanguage "csv"`
or `csv.toggle`). Each step applies at once. A mistake (a value that does not fit, a column that is not there) stops
the macro at that line (`onerror continue`: it goes on, `$$error` true).

| Step | What |
|---|---|
| `csv.delimiter ";"` | The delimiter (a tab: `"\t"`); a second value `"trim"` or `"notrim"`: spaces around values dropped or kept |
| `csv.firstDataLine 2` | The line the data starts on, 1-based; the lines above it are not data |
| `csv.header 1` | The line with the column names, 1-based; `0`: none. On or below the first data line, the data starts on the line after it |
| `csv.quote "\""` | The quote; two values: start and end (`csv.quote "[" "]"`); `""`: none |
| `csv.escape "double"` | A quote inside quotes: `"double"`, `"char"` and the character (`csv.escape "char" "\\"`), `"none"` |
| `csv.column 1 "name" "Id"` | One column, by its place in the file (1-based) or its name, then attributes and values |
| `csv.columnOrder 3 1 2` | The order shown: every column once, by place or name, mixed allowed |

The attributes of `csv.column`, every name and value between quotes (a number may go without):
`name`, `type` (`"text"`, `"integer"`, `"decimal"`, `"date"`, `"boolean"`, `"auto"`), `quote` (both ends), `quoteStart`,
`quoteEnd`, `replace` (a regular expression) and `replaceWith` (what a match becomes; `""`: nothing), `decimal`
(`"."`, `","`), `group` (the thousands sign), `pattern` (a date as written: `"yyyy-MM-dd"`), `format` (as shown),
`align` (`"left"`, `"right"`), `trim`, `hidden` and `local` (`"true"`, `"false"`), `width` (0: fitted). A column
named as a number is reached by its place.

`replace` works on every value of the column before it is read as its type (after `trim`): what the view shows, the
type check, sorting and Guess all see the replaced value; the file stays as it is. Every match is replaced; `$1` in
`replaceWith` is the first group. `""` as `replace` removes it:

```
csv.column "closedAt" "replace" "^null$" "replaceWith" ""
# null becomes an empty value, so the column reads as a date
```

A date pattern has `yyyy yy MM M dd d HH H mm ss`, `fff` for a fraction of a second (any number of digits) and `K`
for the zone (`Z`, `+02:00`, `+0200`); other text as it is, letters between `'`. With `local` a date with a zone is
shown in Windows' time zone; without, as written. The value in the file stays as it is:

```
csv.column "createdAt" "type" "date" "pattern" "yyyy-MM-dd'T'HH:mm:ss.fffK" "local" "true" "format" "yyyy-MM-dd HH:mm"
# 2024-05-01T12:34:56.789Z shows as 2024-05-01 14:34 in the Netherlands
```

`csv.columnOrder` changes the view only; `csv.writeOrder` writes the text in the order shown.

Recording writes what you change in Columns..., in a column's box and in the column view (move, size, hide, show) as
these steps, only what changed: the file first, then a step per column, then the order.

```
#A list with a header line, read as columns
newFile
type "Id,Name,State\n1,Alpha,on\n"
setLanguage "csv"
csv.header 1
csv.column "Id" "type" "integer" "align" "right"
csv.columnOrder "Name" "Id" "State"
```
