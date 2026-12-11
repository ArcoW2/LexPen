# Measuring LexPen in a test copy (plan 51, plan 60)

A Release build in a work folder of its own, with its own data folder, driven over the WebView2 debug port (9334)
with Python Playwright (`pip install playwright`). Your own LexPen is not touched.

Set up a work folder (any folder; `MEASURE_DIR` below):

    dotnet build src/LexPen.csproj -c Release -o "$MEASURE_DIR/app"
    mkdir -p "$MEASURE_DIR/data" "$MEASURE_DIR/work"
    echo '{ "openMaxSize": 0 }' > "$MEASURE_DIR/data/settings.json"
    # a small file to switch to:
    printf '# small\n\ntext\n' > "$MEASURE_DIR/work/small.md"
    cp tools/measure/*.py "$MEASURE_DIR/"

Start the test copy by hand (Git Bash):

    W=$(cygpath -w "$MEASURE_DIR")
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9334 LEXPEN_DATA="$W\\data" "$MEASURE_DIR/app/LexPen.exe" &

Stop it: `Get-Process LexPen | ? { $_.Path -like "$MEASURE_DIR*" } | Stop-Process` (only the test copy).

The scripts:

- `run.sh`: starts the test copy, opens small.md, then `measure.py` (open the 25 MB capture log
  `D:\captures\bankcapturelogprod\20261208-1309.json`, switch tabs; main-thread blocks > 50 ms and a profile each).
- `tree.py "<js>" [min ms] [settle ms]`: one action profiled as a call tree.
- `trace.py "<js>"`: one action traced; the longest main-thread tasks by event.
- `check.py`: line-end counting against the old loop, change markers, tab switching, a screenshot.
- `work.py <folder>`, `pct.py <folder\>`, `ev.py <folder\>`: the status bar's Reading/Saving text and read percent.
- `large.py <file> <shot.png>`: large-file mode (start the copy with `LEXPEN_LARGE_MB=50`; a file whose lines start
  with their own number, 8 digits): open, scroll through windows, Ctrl+End / Ctrl+Home, go to a line, the strip;
  every check compares the top line's text with its number.
- `largeedge.py`: in the large file open in the copy, the view to near each window edge and back; the window read and
  the main-thread blocks over 60 ms.
- `reread2.py <file>`: saves three times (expect no read), then an append by another program (expect one).

In JS passed from Python, write Windows paths with String.raw`...` or pass them as an argument: backslashes in
Python strings are what broke most runs.
