# Plan: Macro names as typed, and theme colours in tab colours

Status: draft 2026-11-12, revised 2026-12-01; executed (2026-12-01); see As built.

## 1. What this is about

- A macro's name cannot hold `\ / : * ? " < > |`, start with `.` or `~`, or end with `.`: it is the file name
  (`macros\<name>.lpm` in the data folder). The New and Give name dialogs close before the name is checked, so a
  refused name is typed again from nothing; Give name does not even put the focus in the field.
- A macro's tab shows its file name (`Report.lpm`); with the name stored encoded (3.1) that would be the encoded
  file name. The tab menu offers Rename, a file rename past the macro's name rules.
- Tab colours (`tab-colours.json`) take only fixed colours, so no rule can follow the app theme.

## 2. The solution, in brief

A macro's name is stored in its file name with the characters a file name cannot hold written as `%` and their hex
code, so every name but an empty one is allowed; the dialogs check the name while they are open and put the focus in
the field. A macro's tab shows its name decoded with `.lpm`, and its tab menu has no Rename. A tab colour value can
be a colour of the app theme (`theme:accent`).

## 3. Details

### 3.1 The name in the file name

- MacroStore gets one pair: `FileName(name)` and `NameOf(fileName)`. PathOf and List use them; nothing else turns a
  name into a file name.
- Written as `%XX` (two hex digits, upper case): `\ / : * ? " < > |`, the control characters, and `%` itself
  (`%25`). Also, so that no name is refused for where a character stands: a leading `.`, `~` or space, a trailing `.`
  or space, and the first letter of a Windows device name (`CON`, `PRN`, `AUX`, `NUL`, `COM1`-`COM9`,
  `LPT1`-`LPT9`, alone or before a dot: `CON` is `%43ON`).
- Read back: every `%XX` is one character; a `%` not followed by two hex digits stays as it is, so a file copied in
  by hand lists under its own name.
- Refusal is left with: an empty name. Two names that differ only in case are one macro, as today.
- The macros folder holds no file with `%` in its name today (looked at 2026-11-11), so nothing is migrated.
- keys.json names a macro by its name, not its file: unchanged.

### 3.2 The dialogs

- `askName` (app.js) gets an optional check: called on OK with the text; a reason keeps the dialog open with the
  reason under the field and the text as typed. New and Give name pass `macroNameRefusal` and the "exists already"
  test; every other caller is unchanged.
- `askName` focuses its field itself (today it only sets the selection). A dialog asked for from a floating pane
  (Macros, Give name...) first brings its window to the front, as the Commands pane does (`host('activate')`,
  palette.js `toDocument`), so the keyboard is in the field.
- Give name renames through the host with the encoded file name (a new `macroRename` host case doing what
  `rename` does, so a tab showing the macro follows), instead of building `to + '.lpm'` in macros.js.

### 3.3 The tab

- A file is a macro when it is `<data folder>\macros\*.lpm` (the folder from the host at start; MacroStore.Dir).
  `docName` gives such a file's name decoded (`Totals: 2026/Q1.lpm`), so the tab, the tab lists, the window title and
  the hidden-tabs menu all show the name; no prefix: `.lpm` says it is a macro. It follows a rename by itself (the
  path is read each time).
- macros.js takes the macro's name from the tab (`docName(...)` without `.lpm`, in Run and Step): decoded, so right.
- The tab menu (and File > Rename) has no Rename for a macro's tab, as it has none for a draft. The Folder pane's
  Rename is left as is: a rename there is a file rename, and the macro takes the decoded new name.
- `show "name"` in a macro matches a tab by its name or path: a macro's tab by its decoded name.

### 3.4 Theme colours in tab colours

- A colour value in a rule (`background`, `color`, `line`) may be `theme:<name>`, `<name>` a colour of the app theme
  as the theme files name it (`accent`, `bg`, `bgBar`, `fg`, `fgDim`, `border`, `select`, ...). It is set as
  `var(--<name in kebab case>)`, so the tab follows a theme change without the rules being read again.
- An unknown name: the rule's problem is shown as other problems are (setTabColours' toast), and that value is left
  out.
- The default `tab-colours.json` and an existing one are not changed: a rule for `*.lpm` in theme colours is the
  user's to add.
- 59-PLAN-tab-colours-settings.md (the settings tab for these rules) offers a theme colour next to a picked colour in
  its colour fields; that plan is revised to say so.

### 3.5 Tests

- MacroStoreTests.cs: FileName / NameOf round trip for `Copy: a/b`, `50%`, `.hidden`, `name.`, ` padded `, `CON`,
  `con.txt`, `~x`; a plain name is unchanged; a lone `%` in a file name reads as itself; List shows decoded names;
  Refusal only for empty or white space; Rename to a name with `:`.
- Tab colours: `theme:accent` gives `var(--accent)`, `theme:bgBar` gives `var(--bg-bar)`; an unknown name is a
  problem and the value is left out.
- By hand: New with `Totals: 2026/Q1`, the macro is listed and played by that name, its tab reads
  `Totals: 2026/Q1.lpm`; a refused name (empty) keeps the dialog open with the reason; Give name from the floating
  Macros pane, typing goes into the field at once; the tab menu of a macro has no Rename; Run and Step from a macro's
  tab still work; a `*.lpm` rule with `theme:accent` recolours on a theme switch.

## 4. Open questions

None.

## 5. As built

- MacroStore: `FileName` / `NameOf` as 3.1; `Refusal` only for an empty name. `PathOf` also finds a file whose name
  reads as the macro's when the encoded one is not there, so a file copied in by hand (`50% off.lpm`) is not only
  listed but also read, played and renamed. `~last.lpm` (the old last recording) stays out of the list by its file
  name. A rename goes through `RenameFiles` (the checks) and the host's `macroRename`, which renames as any file
  (AppHost.Rename), so a tab showing the macro follows; macros.js no longer builds `to + '.lpm'`.
- The page knows the macros folder from a new host case, `macroFolder`; `macroNameOf` / `macroFileName` live in
  app.js next to `docName` (macros.js loads after app.js, and docName is used before it).
- askName: the check is its sixth argument; OK (the button, Enter, Enter in the lines field) runs it and keeps the
  dialog open with the reason; typing on hides the reason. The field gets the focus; when the page does not have it
  (a floating pane asked), the window comes to the front first (`host('activate')`), for every caller.
- Rename is hidden in a macro's tab menu and File > Rename is greyed for it.
- Tab colours: `tabThemeColours` in setTabColours; a name is known when the page has the variable (`--<kebab>`).
  The shipped tab-colours.json only got a comment line on `theme:`; no rule.
- Tests: MacroStoreTests (round trip for the names of 3.5 and `COM1`, `Console`, every sign; a lone `%`; write,
  list, read, rename with signs; a name copied in by hand). The tab colour part (theme names to variables) is in
  app.js, which needs the page: [not yet checked] by hand, with the other by-hand checks of 3.5.

