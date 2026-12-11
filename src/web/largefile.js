'use strict';
// Large-file mode, read-only for now (docs/plans/51-PLAN-large-files.md, step 2; while it is built, behind the switch
// LEXPEN_LARGE_MB, MainForm.LargeFrom). The host keeps the file (LargeText.cs): it builds a line index in the background
// and reads a window of lines on request. The tab's CodeMirror Doc holds only that window; scrolling near its edge reads
// the window around the view and swaps it in, the view kept where it was. The line numbers are the file's
// (firstLineNumber), the overview strip is the scroll bar for the whole file (overview.js), and Ctrl+Home / Ctrl+End
// and Go to line go through the whole file. Everything that needs the whole text is off for such a tab (app.js:
// editable, setMode, diskChange; hexview.js; languages.js hasOutline).

const LARGE_WINDOW = 3000;   // lines in the editor at once [chosen, not measured]
const LARGE_MARGIN = 500;    // the view this near an edge of the window: the window moves
const largeDocs = new Map();   // the host's id -> doc
// Half a window, in lines: of the window now (long lines: fewer than LARGE_WINDOW, by the host's byte limit).
const largeHalf = L => Math.floor((L.count || LARGE_WINDOW) / 2);

// The file opened in large-file mode (loadDoc, app.js: the host answered { large } to read).
async function loadLargeDoc(path, got) {
  const found = findDoc(path);
  if (found) return found;
  await loadEditor();
  largePatchCommands();
  const info = await host('largeOpen', { path });
  const doc = makeDoc({ path, text: '', encoding: info.encoding });
  doc.large = { id: info.id, size: info.size, lines: info.lines, done: false, first: 0, count: 0, more: false, busy: null, want: null };
  largeDocs.set(info.id, doc);
  doc.diskReadOnly = got.readOnly;
  doc.gitHead = null;   // no git markers: they diff the whole text
  largeIndexWork(doc);
  await largeLoad(doc, 0);
  readEol(doc, doc.text);
  if (got.language && packs[got.language]) {   // chosen for this file before (the language selector)
    doc.language = got.language === 'markdown' ? undefined : got.language;
    doc.languageChosen = true;
  } else doc.language = codeLang(path, doc.text);
  doc.lock = await host('lock', { path });
  unfresh(path);
  syncWatchFiles();
  return doc;
}

// The doc is no longer shown in this window (dropDoc, app.js): the host lets go of the file.
function largeDrop(doc) {
  largeDocs.delete(doc.large.id);
  host('largeClose', { large: doc.large.id });
}

// The line index in the status bar, "Indexing lines of name..." with the percent, until the host says it is done.
function largeIndexWork(doc) {
  const L = doc.large;
  workWhile('large' + L.id, `Indexing lines of ${nameOf(doc.path)}...`, new Promise(done => L.indexed = done));
}
events.largeIndex = m => {
  const doc = largeDocs.get(m.id);
  if (!doc) return;
  const L = doc.large;
  L.lines = Math.max(L.lines, m.lines);
  const work = works.get('large' + m.id);
  if (work) { work.percent = m.percent; if (work.shown) showWork(); }
  if (m.done) {
    L.done = true;
    L.lines = m.lines;
    L.indexed();
    if (m.error) toast(`${docName(doc)}: the lines could not all be counted: ${m.error}`, true);
  }
  for (const pane of panes) if (pane.active?.doc === doc) {
    scheduleOverview(pane);
    if (pane.index === state.activePane) updateStatus();
  }
};

// The window from line `first` of the file read and put in; the panes showing it stay on the same lines.
async function largeLoad(doc, first) {
  const L = doc.large;
  first = Math.max(0, Math.min(Math.floor(first), L.lines - 1));
  const got = await host('largeLines', { large: L.id, first, count: LARGE_WINDOW });
  if (!largeDocs.has(L.id) || (!got.count && first > 0)) return;
  L.lines = Math.max(got.done ? got.lines : L.lines, got.first + got.count);
  L.done ||= got.done;
  L.more = got.more;   // the file goes on after the window
  if (got.cut && !L.cutSaid) {
    L.cutSaid = true;
    toast(`${docName(doc)} has a line longer than LexPen shows in large-file mode; it is shown cut.`, true);
  }
  largeSet(doc, got.first, got.count, got.text);
}

function largeSet(doc, first, count, text) {
  const L = doc.large;
  // Where each pane showing it is, in lines of the file.
  const views = panes.filter(p => p.cm && p.active?.doc === doc && p.cm.getDoc() === p.active.cmDoc).map(p => {
    const cm = p.cm, info = cm.getScrollInfo(), top = cm.lineAtHeight(info.top, 'local'), at = cm.getCursor();
    return { pane: p, top: L.first + top, off: info.top - cm.heightAtLine(top, 'local'), line: L.first + at.line, ch: at.ch };
  });
  L.first = first;
  L.count = count;
  doc.text = doc.savedText = text;
  if (doc.cmDoc) {
    L.swapping = true;   // not an edit (onDocChange)
    try {
      doc.cmDoc.setValue(text);
      doc.cmDoc.clearHistory();
      doc.savedGeneration = doc.cmDoc.changeGeneration(true);
    } finally { L.swapping = false; }
  }
  for (const v of views) largePlace(v.pane, v.top, v.off, v.line, v.ch);
}

// The pane's editor on file line `top` (`off` px into it), the cursor on file line `line` when that is in the
// window, else on the top line.
function largePlace(pane, top, off, line, ch) {
  const cm = pane.cm, L = pane.active.doc.large, last = cm.lastLine();
  const clamp = n => Math.min(Math.max(n, 0), last);
  cm.operation(() => {
    cm.setOption('firstLineNumber', L.first + 1);
    if (typeof llPrepare === 'function') {   // its very long lines in windows (longlines.js), the new text's
      llDocs.delete(cm.getDoc());
      llPrepare(cm, cm.getDoc());
    }
    const inside = line >= L.first && line < L.first + L.count;
    cm.setCursor(CodeMirror.Pos(clamp(inside ? line - L.first : top - L.first), inside ? ch : 0), null, { scroll: false });
    cm.scrollTo(null, cm.heightAtLine(clamp(top - L.first), 'local') + off);
  });
  scheduleOverview(pane);
  if (pane.index === state.activePane) updateStatus();
}

// The editor scrolled (onEditorScroll, app.js): near an edge of the window, the window around the view is read.
function largeScrolled(pane) {
  const tab = pane.active, L = tab?.doc.large;
  if (!L || L.busy || pane.cm.getDoc() !== tab.cmDoc) return;
  const cm = pane.cm, info = cm.getScrollInfo();
  const top = cm.lineAtHeight(info.top, 'local'), bottom = cm.lineAtHeight(info.top + info.clientHeight, 'local');
  // A window of few lines (long ones: the host's byte limit) keeps a quarter of it as the margin, so the view is never
  // near both edges at once; and the same window is never read again.
  const margin = Math.min(LARGE_MARGIN, Math.floor(L.count / 4));
  const first = Math.max(0, L.first + Math.round((top + bottom) / 2) - largeHalf(L));
  if (first !== L.first && ((top < margin && L.first > 0) || (bottom > L.count - margin && L.more)))
    largeRun(tab.doc, () => largeLoad(tab.doc, first));
}

// One read of the host at a time per doc; `want` (a drag on the strip) keeps only the last target asked meanwhile.
function largeRun(doc, job) {
  const L = doc.large;
  L.busy = (async () => {
    try { await job(); while (L.want) { const w = L.want; L.want = null; await w(); } }
    finally { L.busy = null; }
  })();
  return L.busy;
}

// File line `line` at the top of the pane's view (the overview strip).
function largeShow(pane, line) {
  const doc = pane.active?.doc, L = doc?.large;
  if (!L) return;
  const show = async () => {
    if (pane.active?.doc !== doc) return;
    const cm = pane.cm, view = cm.lineAtHeight(cm.getScrollInfo().clientHeight, 'local') - cm.lineAtHeight(0, 'local') + 1;
    if ((line < L.first || line + view > L.first + L.count) && !(line >= L.first && !L.more))
      await largeLoad(doc, line - largeHalf(L));
    if (pane.active?.doc === doc) pane.cm.scrollTo(null, pane.cm.heightAtLine(line - L.first, 'local'));
  };
  if (L.busy) L.want = show;
  else largeRun(doc, show);
}

// The cursor to file line `line` (0-based), column `ch`, the line brought into view (Go to line, Ctrl+Home / End).
async function largeGoTo(pane, line, ch = 0) {
  const doc = pane.active?.doc, L = doc?.large;
  if (!L) return;
  while (L.busy) await L.busy;
  line = Math.max(0, Math.min(line, L.lines - 1));
  if (line < L.first || line >= L.first + L.count) await largeRun(doc, () => largeLoad(doc, line - largeHalf(L)));
  if (pane.active?.doc !== doc) return;
  const cm = pane.cm, at = CodeMirror.Pos(Math.max(0, Math.min(line - L.first, cm.lastLine())), 0);
  at.ch = Math.min(ch, cm.getLine(at.line).length);
  cm.setCursor(at);
  revealFound(cm, at);
  cm.focus();
}

// Go to line (actions.js) for a large file: its line numbers are the file's.
async function largeAskLine(pane) {
  const L = pane.active.doc.large, here = L.first + pane.cm.getCursor().line;
  const of = L.done ? `1 to ${L.lines}` : `1 to at least ${L.lines}`;
  const answer = await askName(`Go to line (${of})`, String(here + 1), 'A line number, +n or -n, or with :column');
  if (answer === null || answer === '') return;
  const m = answer.match(/^(\+?)\s*(-?)\s*(\d+)\s*(?:[:,]\s*(\d+))?$/);
  if (!m) return toast(`Not a line number: ${answer}`);
  const target = m[1] || m[2] ? here + 1 + (m[2] ? -m[3] : +m[3]) : +m[3];
  await largeGoTo(pane, target - 1, m[4] ? Math.max(+m[4], 1) - 1 : 0);
}

// Ctrl+Home / Ctrl+End: the start and end of the file, not of the window. (Until the line index is done, the end is
// the last line counted so far.)
let largePatched = false;
function largePatchCommands() {
  if (largePatched) return;
  largePatched = true;
  const paneOfCm = cm => panes.find(p => p.cm === cm);
  for (const [name, toEnd] of [['goDocStart', false], ['goDocEnd', true]]) {
    const own = CodeMirror.commands[name];
    CodeMirror.commands[name] = cm => {
      const pane = paneOfCm(cm), L = pane?.active?.doc.large;
      if (!L) return own(cm);
      largeGoTo(pane, toEnd ? L.lines - 1 : 0, toEnd ? Infinity : 0);
    };
  }
}

// The overview strip as the scroll bar of the whole file (overview.js overviewGeometry): by line, the block as high
// as the view is of the lines known so far. No marks in this mode.
function largeGeometry(pane, track) {
  const cm = pane.cm, L = pane.active.doc.large, info = cm.getScrollInfo();
  const view = Math.max(1, cm.lineAtHeight(info.top + info.clientHeight, 'local') - cm.lineAtHeight(info.top, 'local'));
  const total = Math.max(L.lines, L.first + L.count), range = Math.max(0, total - view);
  const thumb = range ? Math.min(track, Math.max(OVERVIEW_THUMB, track * view / total)) : track;
  const topLine = () => L.first + cm.lineAtHeight(cm.getScrollInfo().top, 'local');
  return {
    height: track, thumb, range, large: true,
    lineTop: line => line, yOf: line => line / total * track,
    lineAt: y => Math.round(Math.min(1, Math.max(0, (y - thumb / 2) / Math.max(1, track - thumb))) * range),
    blockTop: () => range ? Math.min(1, topLine() / range) * (track - thumb) : 0,
  };
}

// The mouse down on the strip (overview.js overviewDown): the block drags, elsewhere the view jumps there and the
// drag goes on from there.
function largeOverviewDown(pane, e) {
  const g = overviewGeometry(pane);
  if (!g.range) return;
  const box = pane.overviewEl.getBoundingClientRect(), y = e.clientY - box.top, top = g.blockTop();
  const grab = y >= top && y <= top + g.thumb ? y - top - g.thumb / 2 : 0;   // where in the block it was taken
  if (!grab && !(y >= top && y <= top + g.thumb)) largeShow(pane, g.lineAt(y));
  const move = ev => largeShow(pane, g.lineAt(ev.clientY - box.top - grab));
  const up = () => {
    removeEventListener('mousemove', move);
    removeEventListener('mouseup', up);
    pane.overviewView.classList.remove('mm-dragging');
    pane.cm.focus();
  };
  pane.overviewView.classList.add('mm-dragging');
  addEventListener('mousemove', move);
  addEventListener('mouseup', up);
}
