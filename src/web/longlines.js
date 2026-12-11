'use strict';
// Very long lines in a window across the line (docs/plans/51-PLAN-large-files.md 3.4a). CodeMirror puts a whole line
// in the page, and laying out a line of 100,000+ characters blocks the page for seconds, at every switch to its tab.
// So of a line longer than the window only a window is in the page: about two screens of it. The parts before and
// after it are hidden by collapsed marks, each replaced by an empty space of the size the text would take (wrapped:
// its rows; not wrapped: its width), so the line keeps its size, the scroll bars stay right and columns line up. The
// window follows the view and the cursor: scrolling, a cursor, a find match far along the line take it there before
// the empty part comes into view, so you only see text. The text itself is untouched: editing, find, selections,
// copy, undo and save see the whole line. The marks are not atomic: a selection may end in a hidden part (Shift+End
// selects to the true end of the line). Loaded with the editor (app.js loadEditor).

const LL_MIN = 1000;   // a line this long or shorter is always shown whole
const LL_MARGIN = 2;   // CodeMirror's viewportMargin with windowed lines (its default 10 draws 10 windows above and below)
const llDocs = new WeakMap();   // CodeMirror Doc -> { win, cols, cw, lh, wrap, count, lines }

// What the window is measured in: characters per row, the row height, and the window's length (wrapped: two screens
// of rows; not wrapped: four widths, room to scroll sideways).
function llMetrics(cm, wrap = cm.getOption('lineWrapping')) {
  const scroller = cm.getScrollerElement(), cw = cm.defaultCharWidth(), lh = cm.defaultTextHeight();
  if (!scroller.clientWidth) return { win: 8000, cols: 100, cw, lh, wrap };   // not laid out yet
  const width = scroller.clientWidth - cm.display.gutters.offsetWidth - 8;
  const cols = Math.max(20, Math.floor(width / cw)), rows = Math.max(10, Math.floor(scroller.clientHeight / lh));
  return { win: wrap ? 2 * cols * rows : 4 * cols, cols, cw, lh, wrap };
}
const llThreshold = st => Math.max(LL_MIN, Math.floor(st.win * 1.25));   // a little longer than the window: whole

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

// The empty space that stands for `count` hidden characters: as many rows (wrapped) or as wide (not wrapped).
function llGap(count, st) {
  const el = document.createElement('span');
  el.className = 'mm-ll-gap';
  if (st.wrap) el.style.cssText = `display:inline-block;vertical-align:top;width:100%;height:${Math.ceil(count / st.cols) * st.lh}px`;
  else el.style.cssText = `display:inline-block;width:${count * st.cw}px;height:1px`;
  return el;
}

// Shows line n of the doc in a window around `center` (a character; null: where its window was, else its start).
// Returns true when the marks changed.
function llWindowLine(doc, n, center, st) {
  const len = doc.getLine(n).length;
  const old = llMarksOn(doc, n, len);
  if (len <= llThreshold(st) || llFolded(doc, n, len)) {
    old.forEach(m => m.clear());
    return old.length > 0;
  }
  let [start] = llWindowOf(doc, n, len);
  if (center != null) start = Math.round(center - st.win / 2);
  start = Math.max(0, Math.min(start, len - st.win));
  const end = Math.min(len, start + st.win);
  if (st.wrap) start -= start % st.cols;   // whole rows hidden, so the text keeps its place in the row
  if (old.length && old.every(m => m.llFor === st)) {
    const [was, wasEnd] = llWindowOf(doc, n, len);
    if (was === start && wasEnd === end) return false;
  }
  old.forEach(m => m.clear());
  const hide = (from, to) => {
    try {
      const m = doc.markText(CodeMirror.Pos(n, from), CodeMirror.Pos(n, to), { collapsed: true, replacedWith: llGap(to - from, st),
        handleMouseEvents: false, clearWhenEmpty: false, inclusiveLeft: false, inclusiveRight: false });
      m.llWindow = true;
      m.llFor = st;
      m.atomic = false;   // a cursor or a selection end may be inside: the window then moves there
    } catch { /* a fold or another collapsed part overlaps: the line stays whole there */ }
  };
  if (start > 0) hide(0, start);
  if (end < len) hide(end, len);
  return true;
}

// Every line of the doc, for an editor: before the doc is shown (so no long line is ever laid out whole), and when
// the window's measures change (wrap switched: `wrap` the new value, before it applies; the editor resized).
function llPrepare(cm, doc, wrap) {
  const m = llMetrics(cm, wrap);
  let st = llDocs.get(doc);
  if (st && st.wrap === m.wrap && st.cols === m.cols && Math.abs(st.win - m.win) < st.win / 4 && st.lines === doc.lineCount())
    return llMargin(cm, st);
  st = { ...m, count: 0, lines: doc.lineCount() };
  llDocs.set(doc, st);
  const threshold = llThreshold(st);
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
  const edge = Math.floor(st.win / 8);
  let moved = false;
  cm.operation(() => {
    for (const r of doc.listSelections()) {
      const n = r.head.line, len = doc.getLine(n).length;
      if (len <= llThreshold(st)) continue;
      const [start, end] = llWindowOf(doc, n, len), ch = r.head.ch;
      const inside = ch >= (start > 0 ? start + edge : 0) && ch <= (end < len ? end - edge : len);
      if (!inside && llWindowLine(doc, n, ch, st)) moved = true;
    }
  });
  if (moved) cm.scrollIntoView(null, 40);
}

// The character of line n at height y (the editor's own coordinates; wrapped lines): in the text by the editor, in an
// empty part by its share of that part.
function llCharAtY(cm, n, y, start, end, len) {
  const top = cm.heightAtLine(n, 'local'), bottom = n < cm.lastLine() ? cm.heightAtLine(n + 1, 'local') : top + cm.getLineHandle(n).height;
  const textTop = start > 0 ? cm.charCoords(CodeMirror.Pos(n, start), 'local').top : top;
  const textBottom = end < len ? cm.charCoords(CodeMirror.Pos(n, end), 'local').bottom : bottom;
  if (y < textTop) return Math.round(start * Math.max(0, y - top) / Math.max(1, textTop - top));
  if (y > textBottom) return Math.round(end + (len - end) * (y - textBottom) / Math.max(1, bottom - textBottom));
  return cm.coordsChar({ left: 0, top: y }, 'local').ch;
}

// The view scrolled: a long line whose shown part comes near an empty part gets its window moved first, keeping what
// is on screen where it was.
function llScrolled(cm) {
  const doc = cm.getDoc(), st = llDocs.get(doc);
  if (!st?.count) return;
  const info = cm.getScrollInfo(), vp = cm.getViewport(), edge = Math.floor(st.win / 8);
  let fix = null;
  cm.operation(() => {
    for (let n = vp.from; n < vp.to; n++) {
      const len = doc.getLine(n).length;
      if (len <= llThreshold(st)) continue;
      const [start, end] = llWindowOf(doc, n, len);
      let a, b, anchorY = null;
      if (st.wrap) {
        const top = cm.heightAtLine(n, 'local'), bottom = n < cm.lastLine() ? cm.heightAtLine(n + 1, 'local') : top + cm.getLineHandle(n).height;
        const y0 = Math.max(info.top, top), y1 = Math.min(info.top + info.clientHeight, bottom);
        if (y1 <= y0) continue;
        a = llCharAtY(cm, n, y0, start, end, len);
        b = llCharAtY(cm, n, y1, start, end, len);
        anchorY = y0;
      } else {
        a = Math.floor(info.left / st.cw);
        b = Math.ceil((info.left + info.clientWidth) / st.cw);
      }
      const fine = (start === 0 || a >= start + edge) && (end === len || b <= end - edge);
      if (fine) continue;
      if (llWindowLine(doc, n, (a + b) / 2, st) && anchorY != null && !fix) fix = { n, a, y: anchorY };
    }
  });
  // Wrapped: the first character seen stays where it was (the empty parts are only near the real size).
  if (fix) {
    const now = cm.charCoords(CodeMirror.Pos(fix.n, fix.a), 'local').top;
    if (Math.abs(now - fix.y) > 1) cm.scrollTo(null, info.top + now - fix.y);
  }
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
        if (len > llThreshold(st) && !llMarksOn(doc, n, len).length) st.count++;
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
  let frame = 0;
  cm.on('scroll', () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; llScrolled(cm); }); });
  let resized = 0;
  new ResizeObserver(() => {
    clearTimeout(resized);
    resized = setTimeout(() => llPrepare(cm, cm.getDoc()), 200);
  }).observe(cm.getWrapperElement());
}
