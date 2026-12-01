# Plan: step by step runs the macro as it is edited, and a Set next line

Status: executed (2026-12-01); see As built.

## 1. What this is about

Step by step reads the macro's text once, when it starts (`stepThisMacro`, `src/web/macros.js`), and runs that
program to the end. A line changed while paused is not run as changed: the old line runs, the changed one only on
the next start. And there is no way back: a step that went wrong cannot be tried again, changed or not, without
starting the whole macro again (and undoing what it did to the document by hand).

## 2. The solution, in brief

While paused, the macro's tab is the program. Step, Step into and Continue first take in what was edited since the
last pause: the text is read again, and when it has no errors the run goes on in the new program at the line it was
paused on (that line wherever the edits moved it), with every variable kept. When the edited text has errors, the
stepper stays where it is and says so; nothing runs until the errors are fixed or the macro is stopped.

A new action, Set next line (Ctrl+Shift+F10, and a button in the Step by step pane), makes the cursor's line in the
macro's tab the next one to run, without running anything. It stays inside what is running now: the macro itself, or
the one procedure or function it is paused in. A line outside it is refused.

`use`d macros are not part of this: they are read once, at the start, as now.

## 3. Details

### 3.1 What the runner keeps per frame (macrolang.js)

Today `run(frame)` keeps its place in two local variables (`code`, `pc`) and a local `back` list (where a gosub
returns to). A new program cannot reach those. They move into the frame: `frame.scope` (already there),
`frame.pc`, `frame.back`; the loop reads `frame.scope.code[frame.pc]` each turn. The frames that are running are kept
in a list (the call stack: the macro's frame first, the paused one last), so a new program can be applied to all of
them. `procs` (the procedures and functions by name) is replaced in place, so calls made after the swap find the new
ones.

macrolang.js stays free of LexPen: it gets the new text and a way to map lines, never the editor.

### 3.2 Taking in the edits (each resume)

- `options.pause` may resolve to more than "go on" or "stop": also "go on, with this text" and "go on from this line".
  macros.js decides when; macrolang.js does the swap.
- macros.js knows the text changed when the tab's text differs from the text the program was made from (kept as a
  string at each start or swap).
- The new text is read as now (`macroProgram` and `macroCheck`, with the same context as Run). Errors: no swap, no
  step; the Step by step pane shows "the edit has errors (line n: message): fix it or Stop" in place of where it is.
  The tab already marks the errors as you type. Warnings do not block.
- Lines are mapped from old to new with CodeMirror line handles: at each start or swap, a handle per line of the
  macro's tab; after the edits, `handle.lineNo()` is that line's new number, or null when it was deleted. An edit
  inside a line keeps its handle.
- Every frame on the call stack is moved to the new program:
  - its scope: the new program's main, or the procedure / function with the same name;
  - its place: the step it was at, found by its line (mapped) and which step of that line it was (a line can have
    more than one: a one-line if, a case);
  - its gosub returns (`back`) the same way, by the gosub's line;
  - the hidden switch values (`#switch<n>`, named by the switch's place in the code) renamed to the switch's new
    place, so a case being tested still sees the value.
- When a frame cannot be moved (its procedure was deleted or renamed, its line deleted, the line no longer has that
  step), there is no swap: the pane says which ("the line this procedure was at, 41, is gone") and the stepper stays.
  For the paused frame there is one way out: Set next line to a line that is still there.
- The paused line itself may be the changed one: it has not run yet (a pause comes before its line), so it runs as
  changed. That is the "try again" of 1, together with Set next line.
- A caller paused in the middle of a line (`set $x = f()`, paused inside `f`) finishes that line as it was when it
  started; its edits count from its next line on.
- Variables keep their values and types. A `set $x:int` changed to `:float` gives the error it gives now ("has a
  type already") when that line runs.
- Breakpoints are line handles already: they move with the edits.

### 3.3 Set next line

- Only while paused, with the cursor in the macro's tab being stepped; elsewhere the action is off (as Continue and
  Stop are).
- It takes in the edits first (3.2); with errors it does nothing but say so.
- Allowed: a line of the scope that is paused now. In the macro: any line outside its procedures and functions. In a
  procedure or function: a line between its `procedure` / `function` line and its end. Anything else is refused with
  a message ("Set next line stays inside jsonMoveTo"). The callers are never changed: the frame and its call stack
  stay as they are, only its place moves.
- The cursor's line need not hold a step (a comment, a blank line, a label, `endif`, `else`): the next line from there
  on that step by step would stop at (as the pause skips labels, jumps and the implicit return). None left in the
  scope: refused.
- Into or out of a block (an `if`, a loop with goto, a gosub's part of the macro) is allowed: the program is flat
  steps, so a jump into the middle of an if is just the next step. A `return` reached after jumping into a gosub's
  part without a gosub is the error it is today.
- Nothing runs: the marked line moves, the variables stay; Step then runs that line.

### 3.4 Where it shows

- Step by step pane: a fifth button, Set next line, with its key in its title, as the other four (`STEP_BUTTONS`).
- The message for an edit with errors or a refused move in the pane's "where" line, as `Line 20` is shown now.
- Ctrl+Shift+F10 for `macro.setNextLine` in `src/defaults/keys.json`, beside F9-F11 (Ctrl+Shift+F10 is Visual
  Studio's Set Next Statement). The defaults have no Ctrl+Shift+F10 yet (checked 2026-12-01).

### 3.5 What does not change

- Run, Play, Play X times, Play to the end: read once, as now. Only step by step takes edits in.
- `use`d macros: read from their files at the start, never again during the run; not stepped into.
- Edits while the macro runs between pauses (Continue to a breakpoint) are taken in at the next pause's resume.

### 3.6 Tests

- `MacroLangTests` (Jint), the runner with a scripted pause:
  - a later line edited while paused runs as edited; lines inserted and deleted above the paused line keep it on
    the right line; variables keep their values;
  - the paused line edited runs as edited;
  - paused in a function, its caller's line edited: the caller finishes its line as it was, then goes on in the new
    text;
  - an edit with errors: no swap, the run stays; fixed, it goes on;
  - a procedure on the call stack renamed or its line deleted: no swap, with the message;
  - paused inside a switch: after a swap the next case still sees the switch's value;
  - Set next line: back to an earlier line in the macro, in a procedure; refused out of the procedure, into another
    one, and past the last step.
- In the app: a macro stepped, a line changed and run again via Set next line, an edit with errors (the pane's
  message, Step does nothing), the button and the key.

## 4. Open questions

None.

## 5. As built

- As planned, with these differences and additions:
  - A line whose call took edits in (paused inside `f` in `if f() then`) jumps to its target in the edited code: the
    runner keeps, per frame, how places moved during the line (swaps can follow each other) and moves the jump with
    it. A target that is gone stops the run with "the line this jumps to is gone (edited meanwhile)". The plan did
    not cover this jump.
  - The marked line and the breakpoints follow the edits before they are taken in: the line shown is the running
    line's line handle, not its number in the text that runs.
  - Set next line with the cursor in another tab is refused in the pane ("the cursor goes in the macro's tab").
  - The messages read "Line n: <why>" in the pane; an edit with a mistake: "the edit has an error, line n: <message>
    (fix it, or Stop)".
- The runner's side: `runMacro`'s `options.pause` may resolve to `{ program, map, line }`; frames keep `pc` and
  `back`, a frame stack, `swap` and `setNext` (`src/web/macrolang.js`). LexPen's side: `macroPause`, `macroEdits`,
  `macroShownLine`, `macroDebugWhere`, the action `macro.setNextLine` (`src/web/macros.js`), the button
  (`src/web/step.html`), Ctrl+Shift+F10 (`src/defaults/keys.json`), docs/features.md.
- Tested: `MacroLangTests`, the cases of 3.6 (the runner with a scripted pause); the whole suite passes. Not yet
  checked in the app: the tab read again on Step, the marked line after edits, the button and the key.
