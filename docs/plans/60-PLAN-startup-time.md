# Plan: LexPen shows a file within a second; a preview at once

Status: draft 2026-12-09, revised 2026-12-11 (the goal: within 1 s, never more than 2 s; LexPen kept running and
warm), revised 2026-12-12 (the open questions answered); step 1 built 2026-12-12 (see As built); its measurements
contradict 3.1's time before Main, so steps 2 to 4 wait for a decision (4). The number in the file name is the priority; rename to reorder.

## 1. What this is about

Starting LexPen takes 5 to 10 seconds, and the stall log has morning starts with a host stall of 13.7 s (2026-12-09),
7.0 s (12-08) and 5.7 + 6.5 s (12-07). The goal: a file asked for (a double-click, Open with, the command line) is
shown within 1 s, never later than 2 s; a preview in Explorer's preview pane or Foldex shows almost at once.

Even with LexPen already running, opening a file from Explorer is slow: every start of LexPen.exe pays 1.6 to 1.9 s
before Main (3.1), and only then does the new process see the running one and hand the file over (Program.cs: the
mutex, then the pipe). Measured fact for the exe's start; the handover itself after Main [not yet measured].

## 2. The solution, in brief

With a setting (off by default), LexPen stays running in the background, started at logon, and keeps one window ready that is fully started and
hidden: its WebView2 and page loaded, the editor's scripts run. Opening a file shows that window with the file and
makes the next spare in the background. Explorer hands a file to the running LexPen without starting a process (a
COM verb, as the previewer already does), and every other start goes through a small native launcher that only
passes the file on. The previewer keeps a warm preview view the same way. The cold start (no LexPen running) gets
the fixes already planned: the start's steps marked and measured, what can wait after the window, a large file after
the window, and the page's files out of the exe only when a test build shows it starts faster.

## 3. Details

### 3.1 Measured (2026-12-09)

A published build (single file, ReadyToRun, as the installed one), a throwaway data folder, started from the
command line; the times are from the process's own start (Process.StartTime), written by temporary marks in Main and
in the window (not committed). Three to four runs each; the first run after a new build is slower (3.4 to 3.5 s
before Main: the new exe scanned).

| Step | Time |
|---|---|
| Process start to Main | 1.6 to 1.9 s |
| Main to new AppHost | about 0.1 s |
| AppHost: settings, themes, language packs, macros watched (WatchSettings, WatchThemes, WatchLanguages, WatchMacros) | 0.5 s |
| Launch: the window made, its OnLoad asks for the browser | 0.6 s |
| WebView2 environment and control | 0.5 to 0.6 s |
| The page loaded and asking init | 0.5 s |
| A small file shown after init | about 0.6 s (the editor's scripts) |
| The 25 MB capture log in the session: read before the editor loads | 1.3 to 2.2 s more |

The exe, measured with an empty WinForms app published the same way:

| Empty app | Process start to Main |
|---|---|
| As it is (0.18 MB) | 0.44 to 0.49 s |
| With 15 MB embedded as a resource, never read | 1.54 to 1.57 s |
| With the 15 MB as a file next to the exe, read whole at start | 0.44 to 0.68 s, the read 17 to 38 ms |

So most of LexPen's 1.6 to 1.9 s before Main is its size: 16.9 MB, nearly all of it the page's files (web\, with
mermaid, pdf.js, KaTeX).

What this means for the goal: WebView2 and the page alone take 1.0 to 1.1 s in these runs, the editor's scripts
about 0.6 s more. A cold start cannot reach 1 s with any change to LexPen's own steps; only a LexPen that is already
running and warm can. The cold start aims at under 2 s (3.6).

### 3.1a Measured again with the timing lines (2026-12-12)

The same kind of build (published, single file, ReadyToRun) in the scratchpad, a throwaway data folder, small.md on the
command line, closed with its window's close between runs; the lines step 1 writes (stalls.log). In ms, each step
since the one before:

| Run | To Main | Before the host | Settings | Themes | Language packs | Macros, registered | Window | Browser | Page (init) | Shown | Total |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 (first after the build) | 942 | 359 | 35 | 448 | 1016 | 1 | 156 | 493 | 401 | 1383 | 5234 |
| 2 | 72 | 60 | 64 | 36 | 89 | 1 | 131 | 401 | 360 | 1304 | 2517 |
| 3 | 72 | 55 | 64 | 32 | 85 | 1 | 117 | 312 | 257 | 1269 | 2265 |
| 4 | 77 | 59 | 61 | 36 | 85 | 2 | 120 | 319 | 263 | 1259 | 2281 |

A handover (a second LexPen.exe with a file, the first one running with its window): 105 to 121 ms in four runs, from
the second process's start to the file shown in the open window.

What differs from 3.1: the time before Main is 72 to 77 ms, not 1.6 to 1.9 s (only the first run after the build,
942 ms, comes near). Why 3.1 measured more is [not yet checked]; a virus scanner reading the exe at each start is one
explanation that fits both the first run here and 3.1. The largest part now is the page's own start after init (the
languages, keys, ribbon, session, the file read and shown): about 1.25 s.



- **A setting, off by default** (Settings: "Keep LexPen running in the background"). On: an entry in the user's Run
  key (`LexPen.exe -Background`), written when the setting is turned on and at LexPen's start as the Explorer menu
  entries are; off: the entry removed, and LexPen behaves as today. It starts at below-normal priority and a few seconds
  after logon [delay not yet chosen], so it does not slow the logon itself.
- **Stays running** when the last window closes: no window, no tray icon. Today a LexPen with no window and no
  preview ends after 120 s (EndWhenIdle, for -Embedding); with the background setting on it does not end. Exit
  from the File menu still ends it (and says so once: "LexPen keeps running in the background to start fast; Exit
  ends it until the next logon").
- **A spare window**: one MainForm made and shown off-screen (or hidden: whether WebView2 loads and lays out in a
  hidden window [not yet checked]), with its WebView2, the page loaded and init done, the editor scripts run and an
  empty editor made. Opening a file: the spare gets the file and the session's place, moves on screen and is
  activated; a new spare is made in the background, at idle.
- **What a spare does not have** until it is used: the session's tabs (it is a new window; when the open adds to an
  existing window instead, that window is already warm).
- **Memory**: a spare window holds a WebView2 renderer: [not yet measured]. Measured in step 1 before choosing
  whether one spare is kept always or only once LexPen was used this logon.
- **Updates**: a new exe over the running one: the background LexPen sees its exe changed (the version file next to
  it, or the exe's write time) and restarts itself when it has no window open.

### 3.3 Handing a file over without a process start

(Measured in 3.1a: a handover is already about 0.1 s here. This section only pays off where the exe's start is slow
on the machine LexPen is installed on, which the timing lines there will show.)

- **From Explorer** (double-click, Open with, View in LexPen): the file types' open verb gets a `DelegateExecute`
  COM class (IExecuteCommand) that the running LexPen registers at its start, as it registers the previewer's class
  (Previewer.Serve). Explorer calls into the running LexPen; no process starts. With no LexPen running, Windows
  starts `LexPen.exe -Embedding` for it, as for the previewer.
- **Everything else** (the command line, other programs, a shortcut): `LexPen.exe` becomes a small native launcher
  (C, or .NET NativeAOT: [not yet chosen], whichever starts faster: [not yet measured]) that tries the running
  LexPen's pipe and passes the arguments; only when none answers does it start the app itself (`LexPen.App.exe`, or
  the same exe in another mode). The launcher's start is what a user waits for; the app's 1.6 to 1.9 s go only to the
  cold start.
- The handover answers as soon as the window is shown, so the launcher ends at once.

### 3.4 The preview

- The running LexPen keeps one previewer view warm (a WebView2 with the page and init done, no file), as the spare
  window. A host's SetWindow takes that view and reparents it; the next one is made at idle.
- A series of files in the preview pane reuses the view already (56-PLAN-preview-handler.md: SetWindow ... Unload);
  that stays.
- With no LexPen running, the first preview is a cold start (3.6); the background LexPen of 3.2 makes that rare
  when the setting is on.

### 3.5 The page's files in a pack next to the exe

Only when it measurably speeds the start: first a test build of LexPen with the pack, against the single exe, measured
as in 3.1 (the empty app's difference is not taken as LexPen's). No gain: the exe stays one file and this section is
dropped.

- One file, `LexPen.web` next to the exe, made by the build from `src\web` (a zip without compression, or a simple
  index plus the files after it: [not yet chosen], whichever WebFiles reads fastest by name). WebFiles opens it once
  and serves each request from it, as it serves the resources now. A debug build keeps serving `src\web` itself.
- What it changes from PLAN-app-files.md: LexPen is no longer one exe. Next to it are then `LexPen.web` and
  `WebView2Loader.dll` (already there), the launcher of 3.3, plus `defaults\`. Nothing is unpacked to a temp folder;
  the pack is read in place.
- A pack that is missing or of another version than the exe: LexPen says so at start instead of showing an empty
  window (the version is in the pack's index).
- Also the other LexPen processes gain: Explorer's menu actions, the previewer (-Embedding), the elevated writer.
- Not chosen: a folder of loose files next to the exe (hundreds of files, each opened and scanned on its own;
  [not measured]); WebView2's folder mapping (SetVirtualHostNameToFolderMapping) needs loose files too.

### 3.6 The cold start

The target: the window with the file under 2 s from a cold start (no LexPen running, not the first start after a
new build). Each change measured on its own, as in 3.1.

- The pack (3.5), when its test build shows a gain: the empty app lost 1.1 s before Main; LexPen's gain
  [not yet measured].
- The WebView2 environment created at the start of Main, in parallel with AppHost's watchers and the window, not
  after the window's OnLoad.
- The language packs and themes: the 0.5 s of the watchers is mostly reading every language pack (YAML) and theme;
  [not yet measured] per part. The packs the first document needs come first; the rest in the background after the
  window shows.
- The 0.6 s of making the window: [not yet measured] per part (the form, the session, the layout).
- The editor's scripts (about 0.6 s): [not yet measured] per script; what the first file does not need (mermaid,
  pdf.js, KaTeX, the panels) loads after it shows.
- A large file in the session: today the page reads every restored file before the editor loads; the 25 MB capture
  log adds 1.3 to 2.2 s before anything shows. The window, the editor and the small files come first; a large file
  shows "Reading..." in its tab and fills in when it is read (plan 51's never-blocking rule).
- Not done: a picture of the window as it was last closed, shown until the page is up. It could show a document's
  text to whoever starts LexPen next.

### 3.7 The stall log at start

- Main's steps, AppHost's watchers and the first window's creation are marked (StallLog.Doing), so a slow start is
  logged as "starting: loading the language packs" and not as "not in LexPen's own code".
- The watchdog starts first thing in Main, before AppHost, so the whole start is watched.
- One line per start with the times of its steps (as the table in 3.1), and one per handover (3.3: launcher or COM,
  to the file shown), so a slow start can be compared with a normal one without a test build.

### 3.8 Order of work

1. The timing lines (3.7), so every later step is measured the same way.
2. The background LexPen and the spare window (3.2), and the warm previewer view (3.4): the step that reaches 1 s.
3. The handover without a process start (3.3).
4. The cold start (3.5, 3.6).

### 3.9 Tests

- The timing lines on every start and handover; before and after each change, published, the same throwaway data
  folder, three runs each, the first after a build left out.
- Warm: a double-click in Explorer, Open with, the command line, a second file while a window is open, a preview of
  a series of files: each from the request to the file shown, against the 1 s target.
- Cold: the same with no LexPen running, against 2 s.
- The background LexPen: logon start, no window after the last one closes, Exit, an update over a running one, the
  setting off (the default: no Run entry, ends as today).
- WebFiles: every file the exe served before is served from the pack, byte for byte (a test over WebFiles.Paths);
  a missing or wrong pack gives the message, not an empty window.
- The previewer and Explorer's menu actions still work with the pack and the launcher.

## 4. Open questions

1. The measurements of 3.1a do not show the 1.6 to 1.9 s before Main that steps 2 and 3 (the background LexPen, the
   handover without a process start, the native launcher) were planned around: a handover takes about 0.1 s and the
   time before Main about 75 ms. Before building them: install this build, use LexPen as usual for a day, and look at
   the "start" and "handover" lines in stalls.log (State folder). If the installed LexPen shows the slow times there,
   steps 2 and 3 go ahead as planned; if not, they are dropped and step 4 starts with the page's own start (about
   1.25 s). Which one?

## 5. As built

### Step 1: the timing lines (2026-12-12)

- StartLog.cs: Mark(step) notes the time since the process's start; the first window's first layoutShown writes one
  "start" line to stalls.log with each step's time (to Main, before the host, settings, themes, language packs,
  macros and registrations, window, browser, page, shown). A previewer's start says "the first preview".
- A handover: the launching process sends its own start time with the paths; the running LexPen writes a "handover"
  line when the files are shown: a new window at its first layoutShown, a window open already when the page has
  opened them (events.open sends "opened").
- Main's steps are marked for the stall log too (StallLog.Doing "starting: ..."), and the watchdog now starts before
  the host is made, so a slow start is logged with the step it was in.
- Found while measuring, fixed: a copy of LexPen that is not the exe the previewer is registered with (a test build, a
  debug build, another folder) no longer serves the previews (Previewer.Serve). Before, a test copy served them too and
  could take the previews of the LexPen in use; likely what blocked it on 2026-12-11. Turning the previewer on in the
  settings serves it at once from then on.
- Tests: the full suite (573 passed); the start and handover lines measured in a published copy (3.1a).
