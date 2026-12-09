# Plan: LexPen starts in seconds, not ten

Status: draft 2026-12-09; not started. The number in the file name is the priority; rename to reorder.

## 1. What this is about

Starting LexPen takes 5 to 10 seconds, and the stall log has morning starts with a host stall of 13.7 s (2026-12-09),
7.0 s (12-08) and 5.7 + 6.5 s (12-07). The stall log calls them "not in LexPen's own code (WebView2 or Windows)",
which at start-up is not true: the start's own work is not marked, so the watchdog cannot name it.

## 2. The solution, in brief

The page's files leave the exe for one pack file next to it: the exe's size alone costs about 1.1 s at every start,
because Windows' virus scanner reads the whole exe whenever a process starts from it; a data file next to it does not
cost that. The start's own steps are marked in the stall log, so a slow start says where it was. The language packs,
themes and the first window are measured step by step and what can wait runs after the window shows. A large file in
the session no longer holds up the first window: the window and the editor come first, the large file after
(with plan 51).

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

### 3.2 The page's files in a pack next to the exe

- One file, `LexPen.web` next to the exe, made by the build from `src\web` (a zip without compression, or a simple
  index plus the files after it: [not yet chosen], whichever WebFiles reads fastest by name). WebFiles opens it once
  and serves each request from it, as it serves the resources now. A debug build keeps serving `src\web` itself.
- What it changes from PLAN-app-files.md: LexPen is no longer one exe. Next to it are then `LexPen.web` and
  `WebView2Loader.dll` (already there), plus `defaults\`. Nothing is unpacked to a temp folder; the pack is read in
  place.
- A pack that is missing or of another version than the exe: LexPen says so at start instead of showing an empty
  window (the version is in the pack's index).
- Also the other LexPen processes gain: Explorer's menu actions, the previewer (-Embedding), the elevated writer.
- Not chosen: a folder of loose files next to the exe (hundreds of files, each opened and scanned on its own;
  [not measured]); WebView2's folder mapping (SetVirtualHostNameToFolderMapping) needs loose files too.

### 3.3 The stall log at start

- Main's steps, AppHost's watchers and the first window's creation are marked (StallLog.Doing), so a slow start is
  logged as "starting: loading the language packs" and not as "not in LexPen's own code".
- The watchdog starts first thing in Main, before AppHost, so the whole start is watched.
- One line per start with the times of its steps (as the table in 3.1), so a slow morning start can be compared with
  a normal one without a test build.

### 3.4 The language packs, themes and first window

- The 0.5 s of the watchers is mostly reading every language pack (YAML) and theme; [not yet measured] per part. The
  packs the first document needs come first; the rest in the background after the window shows.
- The 0.6 s of making the window: [not yet measured] per part (the form, the session, the layout).

### 3.5 A large file in the session

- Today the page reads every restored file before the editor loads; the 25 MB capture log adds 1.3 to 2.2 s before
  anything shows. The window, the editor and the small files come first; a large file shows "Reading..." in its tab
  and fills in when it is read (plan 51's never-blocking rule; with large-file mode it opens as that).

### 3.6 Tests

- The timing line of 3.3 on every start; a start before and after each change, published, the same throwaway data
  folder, three runs each, the first after a build left out.
- WebFiles: every file the exe served before is served from the pack, byte for byte (a test over WebFiles.Paths);
  a missing or wrong pack gives the message, not an empty window.
- The previewer and Explorer's menu actions still work with the pack (they start LexPen processes of their own).

## 4. Open questions

1. A second file next to the exe: does that fit how LexPen is installed for you (C:\Win32App\LexPen, copied by hand
   or by a deployment tool), and for the people you give it to? With it, an update is the exe and LexPen.web
   together.
