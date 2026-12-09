'use strict';
// Very long lines in a window across the line (docs/plans/51-PLAN-large-files.md 3.4a). CodeMirror puts a whole line
// in the page, and laying out a line of 100,000+ characters blocks the page for seconds, at every switch to its tab.
// So of a line longer than llThreshold only a window is shown: about what fits in the view. The parts before and
// after it are hidden by collapsed marks, each shown as a sign; the text itself is untouched, so editing, find,
// selections, copy, undo and save see the whole line. The window moves with the cursor (a cursor, a find match, a
// search result far along the line: the window goes there); a click on a sign moves it a window's length on.
// The marks are not atomic: a selection may end in a hidden part (Shift+End selects to the true end of the line).
// Loaded with the editor (app.js loadEditor).

const LL_MIN = 1000;   // a line this long or shorter is always shown whole
const LL_MARGIN = 2;   // CodeMirror's viewportMargin with windowed lines (its default 10 draws 10 windows above and below)
const llDocs = new WeakMap();   // CodeMirror Doc -> { cap, count }

// The window's length: what fits in the view (wrapped: its rows; not wrapped: four widths, room to scroll sideways).
function llCapacity(cm, wrap = cm.getOption('lineWrapping')) {
  const scroller = cm.getScrollerElement();
  if (!scroller.clientWidth) return 4000;   // not laid out yet
  const cols = Math.max(40, Math.floor(scroller.clientWidth / cm.defaultCharWidth()));
  const rows = Math.max(10, Math.floor(scroller.clientHeight / cm.defaultTextHeight()));
  return wrap ? cols * rows : cols * 4;
}
const llThreshold = cap => Math.max(LL_MIN, Math.floor(cap * 1.25));   // a little longer than the window: shown whole

// This line's window marks (and any left by an undo that brought back hidden text with its mark).
const llMarksOn = (doc, n, len) => doc.findMarks(CodeMirror.Pos(n, 0), CodeMirror.Pos(n, len)).filter(m => m.llWindow);
const llFolded = (doc, n, len) => doc.findMarks(CodeMirror.Pos(n, 0), CodeMirror.Pos(n, len)).some(m => m.__isFold);

// The window now shown on line n: [start, end) in characters.
function llWindowOf(doc, n, len) {
  let start = 0, end = len;
  for (const m of llMarksOn(doc, n, len)) {
    const r = m.find();
    if (!r) continue;
    if (r.from.ch === 0) start = r.to.ch; else end = r.from.ch;
  }
  return [start, end];
}

// A hidden part's sign: how much is hidden; a click moves the window there.
function llSign(doc, before, count) {
  const el = document.createElement('span');
  el.className = 'mm-ll-sign';
  el.textContent = before ? `<< ${count.toLocaleString('en-US')} characters ` : ` ${count.toLocaleString('en-US')} characters >>`;
  el.title = 'Part of a very long line, not shown: click to show it (the window follows the cursor)';
  el.addEventListener('mousedown', e => {
    e.preventDefault();
    e.stopPropagation();
    const cm = doc.getEditor(), mark = el.llMark, r = mark?.find();
    if (!cm || !r) return;
    const st = llDocs.get(doc), half = Math.floor((st?.cap ?? 4000) / 2);
    const ch = before ? Math.max(0, r.to.ch - half) : Math.min(r.to.ch, r.from.ch + half);
    cm.setCursor(CodeMirror.Pos(r.from.line, ch));
    cm.focus();
  });
  return el;
}

// Shows line n of the doc in a window around `center` (a character; null: where its window was, else its start).
// Returns true when the marks changed.
function llWindowLine(doc, n, center, st) {
  const len = doc.getLine(n).length;
  const old = llMarksOn(doc, n, len);
  if (len <= llThreshold(st.cap) || llFolded(doc, n, len)) {
    old.forEach(m => m.clear());
    return old.length > 0;
  }
  const cap = st.cap;
  let [start] = llWindowOf(doc, n, len);
  if (center != null) start = center - Math.floor(cap / 2);
  start = Math.max(0, Math.min(start, len - cap));
  const end = Math.min(len, start + cap);
  const [was, wasEnd] = old.length ? llWindowOf(doc, n, len) : [0, len];
  if (old.length && was === start && wasEnd === end) return false;
  old.forEach(m => m.clear());
  const hide = (from, to, before) => {
    const sign = llSign(doc, before, to - from);
    try {
      const m = doc.markText(CodeMirror.Pos(n, from), CodeMirror.Pos(n, to), { collapsed: true, replacedWith: sign,
        handleMouseEvents: false, clearWhenEmpty: false, inclusiveLeft: false, inclusiveRight: false });
      m.llWindow = true;
      m.atomic = false;   // a cursor or a selection end may be inside: the window then moves there
      sign.llMark = m;
    } catch { /* a fold or another collapsed part overlaps: the line stays whole there */ }
  };
  if (start > 0) hide(0, start, true);
  if (end < len) hide(end, len, false);
  return true;
}

// Every line of the doc, for an editor: before the doc is shown (so no long line is ever laid out whole), and when
// the window's length changes (wrap switched: `wrap` the new value, before it applies; the editor resized).
function llPrepare(cm, doc, wrap) {
  const cap = llCapacity(cm, wrap);
  let st = llDocs.get(doc);
  if (st && Math.abs(st.cap - cap) < st.cap / 4 && st.lines === doc.lineCount()) return llMargin(cm, st);
  st = { cap, count: 0, lines: doc.lineCount() };
  llDocs.set(doc, st);
  const threshold = llThreshold(cap);
  const run = () => {
    let n = doc.firstLine();
    doc.eachLine(h => {
      if (h.text.length > threshold || h.markedSpans?.some(s => s.marker.llWindow)) {
        llWindowLine(doc, n, null, st);
        if (h.text.length > threshold) st.count++;
      }
      n++;
    });
  };
  if (doc.getEditor()) doc.getEditor().operation(run); else run();
  llMargin(cm, st);
}

function llMargin(cm, st) {
  const margin = st.count ? LL_MARGIN : 10;
  if (cm.getOption('viewportMargin') !== margin) cm.setOption('viewportMargin', margin);
}

// The cursor (each one) left its line's window, or came close to its edge: the window goes there.
function llFollow(cm) {
  const doc = cm.getDoc(), st = llDocs.get(doc);
  if (!st?.count) return;
  const edge = Math.floor(st.cap / 8);
  let moved = false;
  cm.operation(() => {
    for (const r of doc.listSelections()) {
      const n = r.head.line, len = doc.getLine(n).length;
      if (len <= llThreshold(st.cap)) continue;
      const [start, end] = llWindowOf(doc, n, len), ch = r.head.ch;
      const inside = ch >= (start > 0 ? start + edge : 0) && ch <= (end < len ? end - edge : len);
      if (!inside && llWindowLine(doc, n, ch, st)) moved = true;
    }
  });
  if (moved) cm.scrollIntoView(null, 40);
}

// Lines changed (typing, paste, undo): their windows again, around the cursor when it is on them.
function llChanged(cm, changes) {
  const doc = cm.getDoc(), st = llDocs.get(doc);
  if (!st) return;
  const head = doc.getCursor();
  cm.operation(() => {
    for (const c of changes) {
      const first = c.from.line, last = Math.min(doc.lastLine(), c.from.line + c.text.length - 1);
      for (let n = first; n <= last; n++) {
        const len = doc.getLine(n).length;
        if (len > llThreshold(st.cap) && !llMarksOn(doc, n, len).length) st.count++;
        llWindowLine(doc, n, head.line === n ? head.ch : null, st);
      }
    }
    st.lines = doc.lineCount();
  });
  llMargin(cm, st);
}

// A fold over a windowed line: its window marks would partly overlap the fold's, which CodeMirror refuses. The fold
// goes first; the line's windows are placed again around it (a line with a fold stays whole).
function llSetup(cm) {
  const fold = cm.foldCode;
  cm.foldCode = function (pos, options, force) {
    try { return fold.call(this, pos, options, force); } catch (e) {
      if (!/overlapping/.test(e.message)) throw e;
      const doc = this.getDoc();
      this.operation(() => doc.getAllMarks().filter(m => m.llWindow).forEach(m => m.clear()));
      llDocs.delete(doc);
      const result = fold.call(this, pos, options, force);
      llPrepare(this, doc);
      return result;
    }
  };
  cm.on('cursorActivity', llFollow);
  cm.on('changes', llChanged);
  let resized = 0;
  new ResizeObserver(() => {
    clearTimeout(resized);
    resized = setTimeout(() => llPrepare(cm, cm.getDoc()), 200);
  }).observe(cm.getWrapperElement());
}
