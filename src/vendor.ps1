# Rebuilds web/vendor from node_modules. Run `npm.cmd install` first.
# Only needed when upgrading a library; the output is kept in the project.
$ErrorActionPreference = 'Stop'
$m = Join-Path $PSScriptRoot 'node_modules'
$out = Join-Path $PSScriptRoot 'web\vendor'

function Join-Files([string[]]$files, [string]$target, [string]$sep) {
    $parts = foreach ($f in $files) { Get-Content (Join-Path $m $f) -Raw }
    Set-Content -Path (Join-Path $out $target) -Value ($parts -join $sep) -NoNewline -Encoding utf8
}

if (Test-Path $out) { Remove-Item $out -Recurse -Force }
New-Item -ItemType Directory -Force "$out\katex\fonts" | Out-Null

# Always loaded: markdown renderer + code highlighting.
Join-Files @(
    'markdown-it\dist\markdown-it.min.js',
    'markdown-it-anchor\dist\markdownItAnchor.umd.js',
    'markdown-it-deflist\dist\markdown-it-deflist.min.js',
    'markdown-it-emoji\dist\markdown-it-emoji.min.js',
    'markdown-it-footnote\dist\markdown-it-footnote.min.js',
    'markdown-it-mark\dist\markdown-it-mark.min.js',
    'markdown-it-sub\dist\markdown-it-sub.min.js',
    'markdown-it-sup\dist\markdown-it-sup.min.js',
    'markdown-it-task-lists\dist\markdown-it-task-lists.min.js',
    'markdown-it-texmath\texmath.js',
    '@highlightjs\cdn-assets\highlight.min.js',
    '@highlightjs\cdn-assets\languages\powershell.min.js'   # not in the common set
) 'core.js' ";`n"

# Loaded the first time the editor is shown.
Join-Files @(
    'codemirror\lib\codemirror.js',
    'codemirror\addon\mode\overlay.js',
    'codemirror\mode\xml\xml.js',
    'codemirror\mode\markdown\markdown.js',
    'codemirror\mode\gfm\gfm.js',
    'codemirror\mode\javascript\javascript.js',
    'codemirror\mode\yaml\yaml.js',
    'codemirror\mode\powershell\powershell.js',
    'codemirror\mode\clike\clike.js',
    'codemirror\addon\edit\continuelist.js',
    'codemirror\addon\dialog\dialog.js',
    'codemirror\addon\search\searchcursor.js',
    'codemirror\addon\search\search.js',
    'codemirror\addon\comment\comment.js',
    'codemirror\addon\fold\foldcode.js',
    'codemirror\addon\fold\foldgutter.js',
    'codemirror\addon\fold\brace-fold.js',
    'codemirror\addon\fold\indent-fold.js',
    'codemirror\addon\fold\markdown-fold.js',
    'codemirror\addon\mode\simple.js',      # language packs: colouring rules (simple mode)
    'codemirror\addon\runmode\runmode.js',  # language packs: the same colouring in the preview
    'codemirror\addon\hint\show-hint.js'    # word completion (complete.js)
) 'editor.js' ";`n"

# LexPen's patches to CodeMirror, applied to editor.js; a piece of upstream code not found once exactly stops here
# (CodeMirror changed: look at the patch again).
function Patch-File([string]$target, [string]$old, [string]$new) {
    $file = Join-Path $out $target
    $text = Get-Content $file -Raw
    $at = $text.IndexOf($old)
    if ($at -lt 0 -or $text.IndexOf($old, $at + 1) -ge 0) { throw "Patch for $target not applied: the code to replace is not there once." }
    Set-Content -Path $file -Value ($text.Substring(0, $at) + $new + $text.Substring($at + $old.Length)) -NoNewline -Encoding utf8
}
# swapDoc keeps a doc's line heights and colouring when it comes back to the same editor (docs/plans/51-PLAN-large-files.md
# 3.1): upstream estimates every height and colours again from the top at every swap, seconds on a large file.
Patch-File 'editor.js' @"
        var old = this.doc;
        old.cm = null;
"@.Replace("`r`n", "`n") @"
        var old = this.doc;
        old.cm = null;
        // LexPen patch (vendor.ps1): what the doc's line heights and colouring were made for, for when it comes back
        old.mmShown = { cm: this, wrap: this.options.lineWrapping, height: textHeight(this.display),
          width: this.display.wrapper.clientWidth, modeOption: old.modeOption };
"@.Replace("`r`n", "`n")
Patch-File 'editor.js' @"
    cm.doc = doc;
    doc.cm = cm;
    estimateLineHeights(cm);
    loadMode(cm);
"@.Replace("`r`n", "`n") @"
    cm.doc = doc;
    doc.cm = cm;
    // LexPen patch (vendor.ps1; docs/plans/51-PLAN-large-files.md 3.1): a doc shown in this editor before keeps its
    // measured line heights and its colouring state, unless what they were made for changed. Upstream estimates every
    // height and colours again from the top at every swapDoc: seconds on a large file, at every switch to its tab.
    var shown = doc.mmShown;
    var same = shown && shown.cm === cm && shown.wrap === cm.options.lineWrapping &&
      shown.height === textHeight(cm.display) && shown.width === cm.display.wrapper.clientWidth;
    if (!same) { estimateLineHeights(cm); }
    if (!same || !doc.mode || shown.modeOption !== doc.modeOption) { loadMode(cm); }
    else { startWorker(cm, 100); }
"@.Replace("`r`n", "`n")

Join-Files @('codemirror\lib\codemirror.css', 'codemirror\addon\dialog\dialog.css', 'codemirror\addon\fold\foldgutter.css',
    'codemirror\addon\hint\show-hint.css') 'editor.css' "`n"

# Loaded only when a document contains math / diagrams.
Copy-Item "$m\katex\dist\katex.min.js", "$m\katex\dist\katex.min.css" "$out\katex"
Copy-Item "$m\katex\dist\fonts\*.woff2" "$out\katex\fonts"
Copy-Item "$m\mermaid\dist\mermaid.min.js" $out

# A PDF (docs/plans/executed/PLAN-pdf-view.md): pdf.js, its viewer, and what it loads as it needs it (character maps, the
# standard fonts, the decoders of some image types).
New-Item -ItemType Directory -Force "$out\pdfjs" | Out-Null
Copy-Item "$m\pdfjs-dist\build\pdf.min.mjs", "$m\pdfjs-dist\build\pdf.worker.min.mjs", "$m\pdfjs-dist\web\pdf_viewer.mjs",
    "$m\pdfjs-dist\web\pdf_viewer.css", "$m\pdfjs-dist\LICENSE" "$out\pdfjs"
foreach ($d in 'cmaps', 'standard_fonts', 'wasm', 'iccs') { Copy-Item "$m\pdfjs-dist\$d" "$out\pdfjs" -Recurse }
Copy-Item "$m\pdfjs-dist\web\images" "$out\pdfjs" -Recurse

# Printing (docs/plans/executed/PLAN-printing.md): paged.js lays the document out in pages in the Print window.
Copy-Item "$m\pagedjs\dist\paged.min.js" $out
Copy-Item "$m\pagedjs\LICENSE.md" "$out\paged.LICENSE.md"

# Library versions, shown in the About window.
$versions = [ordered]@{}
foreach ($name in (Get-Content (Join-Path $PSScriptRoot 'package.json') -Raw | ConvertFrom-Json).dependencies.PSObject.Properties.Name) {
    $versions[$name] = (Get-Content "$m\$name\package.json" -Raw | ConvertFrom-Json).version
}
$versions | ConvertTo-Json | Set-Content (Join-Path $out 'versions.json') -Encoding utf8

Get-ChildItem $out -File -Recurse | Where-Object Extension -ne '.woff2' |
    ForEach-Object { '{0,10:N0}  {1}' -f $_.Length, $_.FullName.Substring($out.Length + 1) }
