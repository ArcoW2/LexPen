# Plan: macro forms (gui) and the input statement

Status: draft 2026-12-11; not started. The number in the file name is the priority; rename to reorder.

## 1. What this is about

A macro cannot ask for a typed value. `ask` shows a text with buttons and `messagebox` a text with OK; nothing takes
text from the user. A macro that needs a value (a JSON tag to collect, a name, a date) has to get it from the find bar,
the clipboard or the macro text itself. A macro that needs several values would have to ask for them one box at a time.

## 2. The solution, in brief

A new statement `input $name <text> <default>` asks for one value in a box of its own. On top of it, a small form: `gui
create` starts one, and from then on `input` and `ask` do not show a box but add a field to the form, next to `gui
label` (a text) and `gui group` ... `gui endgroup` (a group box around fields). `gui show` shows the form, modal, with
OK and Cancel; on OK every field's value goes into its variable, on Cancel none do. Each field has its own default.
Fields are placed one under the other by themselves; `x`, `y` (place in the form or group) and `dx`, `dy` (from the
field before), with `width`, move or size one. The form is the host's (WinForms, as `ask` is, with AskForm's
themed check box and option button), so it looks like LexPen's own boxes.

## 3. Details

### 3.1 input, on its own

`input $name <text> <default>`: a box with the text, a text field holding the default (selected, so typing replaces
it), OK and Cancel. OK: the field's text into `$name`. Cancel or closed: `$name` gets `""` and `$$cancelled` is true
(a new system variable, false after any other step). The default may be left out (empty field). A typed variable
(`input $n:int "Count" 10`) checks the value as `set` does; a value that does not fit says so in the box and the box
stays open, instead of stopping the macro.

AskForm has no text field: its `Boxes` are check boxes and its `Choices` option buttons (its own themed `Box` and
`Dot` controls), so a text field is new either way. The page side goes as `ask` does: `env.input` calls the host (`macroInput`), the
document is put on screen first, and the time the box is open does not count for the runaway guard.

Example, the macro that started this plan (the JSON tag, the clipboard as its default when it is short):

```
set $default = ""
if len($$clipboard) < 100 then set $default = trim($$clipboard)
input $tag "Json tag:" $default
if $$cancelled or $tag = "" then stop
```

### 3.2 The form

```
gui create "Collect a JSON tag"
gui label "Every value of the tag goes into a new CSV document."
gui group "What"
  input $tag "Tag:" $default width 200
  ask $where "Search in:" "Whole file" "Selection"
gui endgroup
input $name "Document name:" "AllTags (" & $tag & ")"
gui show
if $$cancelled then stop
```

- `gui create <title>`: starts a form; the title is its caption (default: the macro's name). A form already being
  built is thrown away.
- Between `gui create` and `gui show`, `input` and `ask` add a field and show nothing; their variables are not touched
  yet.
  - `input`: a label (the text) with a text field, the default in it.
  - `ask $name <text> <choice> ...`: a label with a choice of its values (option buttons); the first is chosen, or
    the one equal to the variable's current value. See open question 2.
- `gui label <text>`: a line of text, no variable. Wraps at the form's width.
- `gui group <caption>` ... `gui endgroup`: a group box around the fields between them. Groups may be nested. A group
  not closed at `gui show` is a mistake (Check finds it; running stops there).
- `gui show`: shows the form, modal, OK the default button, Cancel with Esc. OK: every field's value into its variable,
  in the order they were added, each checked against its type (a wrong one: said in the form, which stays open, the
  field focused). Cancel or closed: no variable changes, `$$cancelled` true. The form is gone after `gui show`; a new
  one needs `gui create` again.
- `input`, `ask`, `gui label`, `gui group` outside a form: `input` and `ask` show their own box (3.1, as `ask` does
  now); `gui label` and `gui group` are a mistake.

### 3.3 Layout

Without layout words every element goes under the one before, at the left of its group (or the form), with a fixed
gap; a label and its field side by side, the fields of a group lined up after the longest label. The form and each
group size to what is in them.

Layout words after an element, in any order, each with a number:

| Word | What |
|---|---|
| `x`, `y` | The element's place in its group (or the form), from its top left |
| `dx`, `dy` | The element's place from where it would go by itself: `dy 10` a bit lower, `dx 20` indented |
| `width` | The width of the field (an `input`'s text field, an `ask`'s choices) or of a label or group |
| `height` | A group's height; an `input` with a height above one line is a multi-line field |

To put two fields on one line, the second needs `dy` up to the line of the first and `dx` to the right of it, which is
awkward; `same` (a word without a number) would put the element right of the one before, on its line. Whether `same` is wanted: open question 3.

The unit: open question 1. Whatever it is, the form scales with Windows' display scaling as LexPen's other forms do.

Parsing: the layout words come after the element's own values. They are bare words, not values, so `x 10` cannot be
taken for part of an expression; a value that is a bare word `x` does not exist in the language (a variable has `$`,
a text has quotes). A word given twice, or `x` with `dx`, is a mistake.

### 3.4 Where it goes in the code

- `web/macrolang.js`: parsing of `input`, `gui create|label|group|endgroup|show` and the layout words; the checks
  (`gui endgroup` without `gui group`, a group open at `gui show`, an element outside a form); running: a form being
  built kept in the macro's run state, `input` and `ask` adding to it while one is open.
- `web/macros.js`: `env.input` and `env.showForm` (to the host), the statement list for Statement... and Ctrl+Space,
  the one-line help of each statement.
- Host: `macroInput` and `macroForm` in MainForm's dispatch; a new `MacroForm.cs` that lays out the elements from a
  list (kind, text, default, choices, layout words) and returns the values or "cancelled". `macroInput` may be AskForm
  with a field, or MacroForm with one element (to be decided while building: whichever is less code).
- `src/defaults/macros/reference.md`: `input` under Messages, a section "Forms" with the statements, the layout words,
  an example; `$$cancelled` in the system variables.
- `docs/macro_examples.md`: the JSON tag macro as an example of `input`; a small form.
- The macro language's highlighting (`src/defaults/languages/macro/language.yaml`): the new words.

### 3.5 What is left out

- No other elements than these (a check box, a drop-down list, a file picker could come later; open question 4).
- No events: a field cannot change another while the form is open; the macro sees the values after OK only.
- No buttons of the macro's own on the form: OK and Cancel only (open question 5).
- The form is not kept between runs: the next run starts from the defaults in the macro.

### 3.6 Tests

- MacroLangTests (macrolang.js under Jint): parsing of each new statement and layout word, with their mistakes
  (`gui endgroup` alone, a group left open, `x` with `dx`, a layout word without a number, `gui label` outside a
  form); running with a stub host: `input` outside a form calls `input` and sets the variable; inside a form it adds an
  element and sets nothing until `gui show`; OK sets every variable, Cancel none and `$$cancelled`; the element list
  sent to the host (kind, text, default, layout) for the example in 3.2.
- MacroForm: the layout of a list of elements without layout words, with `x`/`y`, with `dx`/`dy`, in nested groups
  (positions checked, no form shown).
- In the app: the JSON tag macro and the example form, at 100% and 150% display scaling; Esc, Enter, a wrong typed
  value.

## 4. Open questions

1. The unit of `x`, `y`, `dx`, `dy`, `width`, `height`: pixels at 100% scaling (precise, but numbers that mean
   little while writing a macro), or characters and lines of the form's font (`width 30`: thirty characters wide,
   `dy 1`: one line lower)? Recommended: characters and lines.
2. `ask` in a form: option buttons as in 3.2, or a drop-down list? Recommended: option buttons up to a handful of
   values, a drop-down above that, decided by the form.
3. `same` (next to the element before, on its line): wanted, or is `dx`/`dy` enough?
4. More elements now: a check box (`gui check $name <text> <default>`, true / false) or a drop-down list? Not asked
   for; left out unless wanted.
5. Buttons of the macro's own instead of OK / Cancel (`gui show $button "Run" "Preview" "Cancel"`, the name used into
   `$button`, as `ask` does)?
6. The JSON tag macro (All occurrences of a selected Json tag to clipboard) waits for `input`: build `input` (3.1)
   first, on its own, and the macro with it, before the form?
