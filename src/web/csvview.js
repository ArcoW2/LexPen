'use strict';
// The preview of a CSV: the column view (docs/plans/executed/PLAN-csv-columns.md, 3.3). The rows in aligned columns, each
// value in its column's format, drawn per screen (only the rows in view are in the page), the header kept at the top.
// The reading is csv.js; the definition is the document's (detected when it has none). Loaded after csv.js.

// ---------- The definition (3.4) ----------
// Where it comes from when the file opens: next to the file (a CSVW file; doc.csvBeside its path), LexPen's own
// store, else detected (setting csvGuess; off: comma, double quotes, a header line). A kept one is fitted to the
// columns the file has now.
async function csvLoad(doc, text) {
  if (text.includes('\r')) text = text.replace(/\r\n?/g, '\n');
  let found = null;
  try { found = doc.path || doc.draft ? await host('columnsGet', { path: doc.path, draft: doc.draft }) : null; } catch { }
  if (doc.csvDef) return;   // set meanwhile (the pane)
  let def = null;
  if (found?.table) try { def = csvFit(csvwRead(found.table), text); } catch { }
  doc.csvBeside = def && found.beside || null;
  doc.csvDef = def ?? (setting('csvGuess') === false ? csvFit(csvDefinition(), text) : csvDetect(text));
}

// The definition as CSVW, for the store or the file next to it.
const csvTable = doc => JSON.parse(csvwWrite(doc.csvDef, doc.path ? doc.path.replace(/^.*[\\/]/, '') : 'draft.csv'));

// Apply (the pane): the preview redraws with it, and it is kept: next to the file when it came from there or was
// saved there, else in LexPen's store a second later.
// While a macro is recorded the change is written into it as csv.* steps, only what changed (csvSteps); not for a
// change that is recorded as itself (`record: false`: the csv actions, Write the columns in this order).
function csvApply(doc, def, { record = true } = {}) {
  if (record) csvRecord(doc, doc.csvDef, def);
  doc.csvDef = def;
  doc.csv = null;
  for (const tab of tabsOf(doc)) if (paneOf(tab)?.active === tab && tab.mode !== 'edit') render(tab); else tab.stale = true;
  clearTimeout(doc.csvTimer);
  if (doc.csvBeside && doc.path) return csvSaveBeside(doc);
  if (doc.path || doc.draft) doc.csvTimer = setTimeout(() => host('columnsSet', { path: doc.path, draft: doc.draft, table: csvTable(doc) }).catch(() => {}), 1000);
}

function csvRecord(doc, before, after) {
  if (!before || csvBoxPending?.doc === doc || typeof recordingNow !== 'function' || !recordingNow()) return;
  const text = docText(doc).replace(/\r\n?/g, '\n');
  for (const s of csvSteps(before, after, text))
    recordStep(['csv.' + s.action, ...s.values.map(v => typeof v === 'number' ? String(v) : macroQuote(v))].join(' '));
}

// Save definition next to the file: name.csv-metadata.json (or the folder's csv-metadata.json that describes it).
async function csvSaveBeside(doc) {
  if (!doc?.path || !doc.csvDef) return;
  try {
    doc.csvBeside = await host('columnsSaveBeside', { path: doc.path, table: csvTable(doc) });
    toast(`Definition saved: ${doc.csvBeside}`, true);
    if (state.root) refreshTree(false);   // its mark in the Folder pane
  } catch (e) { toast(`The definition could not be saved: ${e.message ?? e}`); }
}

// Keep in LexPen instead (the Columns pane; the Folder pane's Delete name.csv-metadata.json): the file's definition
// next to it to the Recycle Bin, what it held kept in LexPen's store (the host); an open document goes on with it there.
async function csvDeleteBeside(path) {
  let deleted = false;
  try { ({ deleted } = await host('columnsDeleteBeside', { path })); }
  catch (e) { return toast(`The definition file could not be deleted: ${e.message ?? e}`); }
  toast(deleted ? `Column settings of ${nameOf(path)} kept in LexPen only; ${nameOf(path)}-metadata.json deleted (Recycle Bin).`
    : `${nameOf(path)}-metadata.json was not deleted.`, deleted);
  const doc = findDoc(path);
  if (deleted && doc) doc.csvBeside = null;
  if (typeof tellColumnsPane === 'function') tellColumnsPane();
  if (state.root) refreshTree(false);
}

// The document read as CSV, kept until its text changes: { gen, text, def, read, lines (the source line each row
// starts on), widths (per column, in characters), longest (per column, its longest value as shown), order (the shown
// columns as shown), slots (every column in its place: a hidden one as a thin mark) }.
function csvData(doc, text) {
  const gen = doc.cmDoc ? doc.cmDoc.changeGeneration() : -1;
  if (text.includes('\r')) text = text.replace(/\r\n?/g, '\n');   // as the editor has it (a tab not yet in one: as read)
  if (doc.csv && doc.csv.gen === gen && doc.csv.text === text) return doc.csv;
  doc.csvDef ??= csvDetect(text);
  let def = doc.csvDef, read = csvRead(text, def);
  // A column now at another place in the header (an undo of Write the columns in this order, an edit): the definition
  // follows the columns by their names.
  if (read.names && def.columns.some((c, i) => c.name && read.names[i] !== undefined && c.name !== read.names[i] && read.names.includes(c.name))) {
    def = doc.csvDef = csvFit(def, text);
    read = csvRead(text, def);
  }
  const lines = new Int32Array(read.rows.length);
  let line = 0, at = 0;
  read.pre.forEach(p => { for (; at < p.start; at++) if (text.charCodeAt(at) === 10) line++; });
  read.rows.forEach((r, i) => {
    for (; at < r.start; at++) if (text.charCodeAt(at) === 10) line++;
    lines[i] = line;
  });
  const max = setting('csvMaxWidth') || 40, longest = new Array(read.columns).fill(0);
  for (const r of read.rows)
    r.fields.forEach((f, c) => {
      const n = csvCellText(f.text, def.columns[c]).text.length;   // as shown
      if (n > longest[c]) longest[c] = n;
    });
  const widths = longest.map((n, c) => def.columns[c]?.width > 0 ? def.columns[c].width   // set by hand
    : Math.min(max, Math.max(3, n, csvName(read, def, c).length)));
  // The columns in their places: by their order (unset: their place in the file); the hidden ones are not shown.
  const slots = widths.map((_, c) => c).sort((a, b) => (def.columns[a]?.order ?? a) - (def.columns[b]?.order ?? b) || a - b);
  const order = slots.filter(c => !def.columns[c]?.hidden);
  return doc.csv = { gen, text, def, read, lines, widths, longest, order, slots };
}

const csvName = (read, def, c) => def.columns[c]?.name || read.names?.[c] || `Column ${c + 1}`;

// A value as shown: in its column's format, a field with a line break as its first line and '...'.
function csvCellText(raw, col) {
  const shown = csvShow(raw, col), nl = shown.text.search(/[\r\n]/);
  return nl < 0 ? shown : { text: shown.text.slice(0, nl) + '...', ok: shown.ok };
}

// The view's element for the tab: the lines before the data (folded), the header and the body, whose height holds
// every row; csvDraw fills it with the rows in view.
function csvViewElement(tab, text) {
  const data = csvData(tab.doc, text), { read, def, widths, order } = data;
  const view = document.createElement('div');
  view.className = 'mm-csv';
  view.style.setProperty('--rows', read.rows.length);
  view.classList.toggle('mm-csv-sticky', setting('csvStickyHeader') !== false);
  const before = read.pre.filter((p, i) => i !== def.header - 1);   // the header line is the header
  if (before.length) {
    const pre = document.createElement('details');
    pre.className = 'mm-csv-pre';
    pre.innerHTML = `<summary>${before.length} ${before.length === 1 ? 'line' : 'lines'} before the data</summary>`;
    const lines = document.createElement('pre');
    lines.textContent = before.map(p => p.text).join('\n');
    pre.append(lines);
    pre.addEventListener('toggle', () => { tab.lines = null; });
    view.append(pre);
  }
  const head = document.createElement('div');
  head.className = 'mm-csv-head';
  head.append(...data.slots.map(c => {
    if (def.columns[c]?.hidden) return csvGap(c, csvName(read, def, c));
    const cell = csvCell(csvName(read, def, c), widths[c], def.columns[c], c);
    const type = def.columns[c]?.type ?? 'text';
    cell.title = `${csvName(read, def, c)}\n${type === 'date' ? 'date / time' : type}, longest ${data.longest[c]} characters\nDrag the name: move; drag the edge: size (double click: to the longest)`;
    // The name cut in a box of its own, so the edge's handle can reach past the cell on both sides.
    cell.replaceChildren(Object.assign(document.createElement('span'), { className: 'mm-csv-name', textContent: cell.textContent }),
      Object.assign(document.createElement('span'), { className: 'mm-csv-grip' }));
    return cell;
  }));
  csvHeadEvents(tab, head);
  const body = document.createElement('div');
  body.className = 'mm-csv-body';
  const rows = document.createElement('div');
  rows.className = 'mm-csv-rows';
  body.append(rows);
  view.append(head, body);
  tab.csv = { data, body, rows, first: -1, last: -1 };
  return view;
}

function csvCell(text, width, col, c) {
  const el = document.createElement('span');
  el.className = 'mm-csv-cell';
  el.style.width = width + 'ch';
  el.dataset.c = c;
  if (col?.align === 'right') el.classList.add('mm-csv-right');
  el.textContent = text;
  return el;
}

// The rows in view (and a screen above and below) into the body.
function csvDraw(pane) {
  const tab = pane.active, view = tab?.csv;
  if (!view || !view.body.isConnected) return;
  const { data: { read, def, widths, slots, text }, body, rows } = view, count = read.rows.length;
  if (!count) return rows.replaceChildren();
  const r = body.getBoundingClientRect(), p = pane.previewEl.getBoundingClientRect(), h = r.height / count;
  if (!h) return;
  const screen = Math.ceil(p.height / h);
  const first = Math.max(0, Math.floor((p.top - r.top) / h) - screen), last = Math.min(count, first + 3 * screen);
  if (first === view.first && last === view.last) return;
  view.first = first;
  view.last = last;
  rows.style.setProperty('--first', first);
  const out = [], sel = csvSelection(tab);
  for (let i = first; i < last; i++) {
    const row = read.rows[i], el = document.createElement('div');
    el.className = i % 2 ? 'mm-csv-row mm-csv-odd' : 'mm-csv-row';   // every other row: the alternate colour (csvStripes)
    el.dataset.r = i;
    el.dataset.line = view.data.lines[i];
    if (row.problem) {
      el.classList.add('mm-csv-problem');
      el.title = 'An end quote that never comes: the row ends at its line';
    }
    for (const c of slots) {
      if (def.columns[c]?.hidden) { el.append(csvGap(c)); continue; }
      const f = row.fields[c], shown = f ? csvCellText(f.text, def.columns[c]) : { text: '', ok: true };
      const cell = csvCell(shown.text, widths[c], def.columns[c], c);
      if (!shown.ok) cell.classList.add('mm-csv-bad');
      if (f) cell.title = text.slice(f.start, f.end);   // the field as it is in the file
      if (tab.csvCur?.row === i && tab.csvCur.col === c) cell.classList.add('mm-csv-cur');
      if (csvInSelection(sel, i, c)) cell.classList.add('mm-csv-sel');
      if (tab.csvHits?.has(i + ':' + c)) cell.classList.add('mm-csv-hit');   // a match of the find bar (csvfind.js)
      el.append(cell);
    }
    out.push(el);
  }
  rows.replaceChildren(...out);
  if (typeof csvMarkCurrent === 'function') csvMarkCurrent(pane);   // the current match's text (csvfind.js)
}

// Alternate rows (settings csvStripes, csvStripeColour, csvStripeIntensity): every other row (.mm-csv-odd) gets the
// colour mixed into the background. A rule of its own, so the colours are the preview's (its own theme's, when it has
// one), as the theme changes.
function applyCsvStripes(values) {
  let style = document.getElementById('mm-csv-stripes-style');
  if (!style) { style = Object.assign(document.createElement('style'), { id: 'mm-csv-stripes-style' }); document.head.append(style); }
  const pct = Math.min(100, Math.max(0, values.csvStripeIntensity ?? 40));
  style.textContent = values.csvStripes === false ? ''
    : `.mm-csv-row.mm-csv-odd { background: color-mix(in srgb, ${colourCss(values.csvStripeColour, 'border')} ${pct}%, var(--bg)); }`;
}

// The preview's lines for the scroll sync (app.js lineMap): where each row is, by its source line.
function csvLineMap(tab, base) {
  const view = tab.csv, count = view.data.read.rows.length, map = [{ line: 0, y: tab.article.getBoundingClientRect().top - base }];
  if (!count) return map;
  const r = view.body.getBoundingClientRect(), top = r.top - base, h = r.height / count, lines = view.data.lines;
  for (let i = 0; i < count; i++) if (lines[i] > map[map.length - 1].line) map.push({ line: lines[i], y: top + i * h });
  return map;
}

// The row and the field a text offset is in: { row, col } (0-based), or null before the data.
function csvAt(data, offset) {
  const rows = data.read.rows;
  let lo = 0, hi = rows.length - 1, found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (rows[mid].start <= offset) { found = mid; lo = mid + 1; } else hi = mid - 1;
  }
  if (found < 0) return null;
  const fields = rows[found].fields;
  let col = fields.findIndex(f => offset <= f.end);
  if (col < 0) col = fields.length - 1;
  return { row: found, col };
}

const csvPlace = (data, at) => at && `Row ${at.row + 1}, Col ${at.col + 1} (${csvName(data.read, data.def, at.col)})`;

// The bottom bar: the cell under the mouse, else the one the editor's cursor is in (when the document was read with
// its text as it is now).
function csvStatus(pane, cm) {
  const doc = pane.active?.doc, data = doc?.csv;
  if (!data || doc.language !== 'csv') return '';
  if (pane.csvHover) return csvPlace(data, pane.csvHover);
  const cur = pane.active.csvCur;
  if (cur && (!cm || pane.previewEl.contains(document.activeElement))) return csvPlace(data, cur);
  // Read before the editor had it: the same text while unchanged.
  const gen = doc.cmDoc ? doc.cmDoc.changeGeneration() : -1;
  if (!cm || (data.gen !== gen && !(data.gen === -1 && !doc.dirty))) return '';
  return csvPlace(data, csvAt(data, cm.indexFromPos(cm.getCursor('head')))) || '';
}

function csvHover(pane, e) {
  const cell = e.target.closest?.('.mm-csv-row .mm-csv-cell');
  const at = cell ? { row: +cell.parentElement.dataset.r, col: +cell.dataset.c } : null;
  if (at?.row === pane.csvHover?.row && at?.col === pane.csvHover?.col) return;
  pane.csvHover = at;
  updateStatus();
}

// ---------- Sizing, hiding and moving (3.5) ----------
// The header is the view's ruler: each column's name, its right edge a handle. These change the view only; they land
// in the definition (width, hidden, order) as Apply in the Columns pane does.

// A hidden column: a thin mark at its place; a click shows it again.
function csvGap(c, name) {
  const el = document.createElement('span');
  el.className = 'mm-csv-gap';
  el.dataset.c = c;
  if (name !== undefined) el.title = `${name} (hidden; click: show it)`;
  return el;
}

// The definition changed by `change(def)` (a copy), applied and kept; the Columns pane shows it.
function csvChange(doc, change, opts) {
  const def = JSON.parse(JSON.stringify(doc.csvDef)), count = doc.csv?.widths.length ?? def.columns.length;
  for (let c = def.columns.length; c < count; c++) def.columns.push({ name: csvName(doc.csv.read, def, c), type: 'text', align: 'left' });
  change(def);
  csvApply(doc, def, opts);
  if (typeof tellColumnsPane === 'function') tellColumnsPane();
}

// The columns in a new order: `slots` every column in its place; each gets its place as its order.
function csvOrder(doc, slots) {
  csvChange(doc, def => slots.forEach((c, i) => { def.columns[c].order = i; }));
}

function csvMoveBy(doc, c, by) {
  const data = doc.csv, shown = data.order, at = shown.indexOf(c), to = at + by;
  if (at < 0 || to < 0 || to >= shown.length) return;
  const slots = data.slots.slice(), a = slots.indexOf(c), b = slots.indexOf(shown[to]);
  slots.splice(a, 1);
  slots.splice(b, 0, c);
  csvOrder(doc, slots);
}

const csvSizeToLongest = (doc, c) => csvChange(doc, def => { def.columns[c].width = Math.max(1, doc.csv.longest[c]); });
const csvHide = (doc, c) => csvChange(doc, def => { def.columns[c].hidden = true; });
const csvShowAll = doc => csvChange(doc, def => def.columns.forEach(col => delete col.hidden));

// Dragging an edge sizes its column (the cells in view follow; kept when let go); dragging a name moves the column to
// where it is let go; a double click on an edge sizes to the longest value; a click on a hidden column's mark shows it.
function csvHeadEvents(tab, head) {
  const doc = tab.doc;
  head.addEventListener('dblclick', e => {
    const grip = e.target.closest('.mm-csv-grip');
    if (grip) { e.stopPropagation(); csvSizeToLongest(doc, +grip.parentElement.dataset.c); }
  });
  head.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    const cell = e.target.closest('.mm-csv-cell');
    if (!cell) return;
    const c = +cell.dataset.c, startX = e.clientX, view = head.parentElement;
    const grip = e.target.closest('.mm-csv-grip');
    e.preventDefault();
    head.setPointerCapture(e.pointerId);
    let moved = false, width = doc.csv.widths[c];
    const chPx = cell.getBoundingClientRect().width / (width + 1.2);   // its padding: 0.6ch each side
    const move = ev => {
      if (Math.abs(ev.clientX - startX) > 3) moved = true;
      if (!moved) return;
      if (grip) {
        width = Math.max(1, Math.round(doc.csv.widths[c] + (ev.clientX - startX) / chPx));
        for (const el of view.querySelectorAll(`.mm-csv-cell[data-c="${c}"]`)) el.style.width = width + 'ch';
      } else head.classList.add('mm-csv-moving');
    };
    const up = ev => {
      head.removeEventListener('pointermove', move);
      head.removeEventListener('pointerup', up);
      head.classList.remove('mm-csv-moving');
      if (!moved) return;
      if (grip) return csvChange(doc, def => { def.columns[c].width = width; });
      // Let go over another column: this one takes its place.
      const over = [...head.querySelectorAll('.mm-csv-cell')].find(el => { const r = el.getBoundingClientRect(); return ev.clientX >= r.left && ev.clientX < r.right; });
      const to = over ? +over.dataset.c : null;
      if (to === null || to === c) return;
      const slots = doc.csv.slots.slice();
      slots.splice(slots.indexOf(c), 1);
      slots.splice(slots.indexOf(to) + (ev.clientX > startX ? 1 : 0), 0, c);
      csvOrder(doc, slots);
    };
    head.addEventListener('pointermove', move);
    head.addEventListener('pointerup', up);
  });
}

// A click on a hidden column's mark (the header or a row): shown again.
function csvClick(pane, e) {
  const gap = e.target.closest?.('.mm-csv-gap');
  if (gap && pane.active?.csv) return csvChange(pane.active.doc, def => { delete def.columns[+gap.dataset.c].hidden; });
  const cell = e.target.closest?.('.mm-csv-row .mm-csv-cell');
  if (!cell || !pane.active?.csv) return;
  if (e.shiftKey) getSelection().removeAllRanges();   // the cells are the selection, not the text
  csvSetCell(pane, +cell.parentElement.dataset.r, +cell.dataset.c, false, e.shiftKey);
}

// ---------- The current cell ----------
// The column view has a cell cursor (tab.csvCur: { row, col }, the column by its place in the file): a click puts it
// on a cell, the keys move it (Up / Down, Left / Right in the order shown, PgUp / PgDn a screen, Home / End the
// row's first / last column, Ctrl+Home / Ctrl+End the first / last cell, Tab / Shift+Tab the next / previous cell, on
// to the next / previous row at the row's end, as a spreadsheet). The find bar starts from it (csvfind.js).
// `extend` (Shift with a key or a click): the selection, from the anchor (the cell it was on when the extending
// began) to the new cell; without it the selection is gone (docs/plans/executed/PLAN-csv-copy-markdown.md).
function csvSetCell(pane, row, col, reveal = true, extend = false) {
  const tab = pane.active;
  tab.csvAnchor = extend ? tab.csvAnchor ?? tab.csvCur ?? { row, col } : null;
  tab.csvCur = { row, col };
  if (reveal) csvReveal(pane, row, col);
  for (const el of tab.article.querySelectorAll('.mm-csv-cur')) el.classList.remove('mm-csv-cur');
  tab.article.querySelector(`.mm-csv-row[data-r="${row}"] .mm-csv-cell[data-c="${col}"]`)?.classList.add('mm-csv-cur');
  csvMarkSelection(tab);
  updateStatus();
}

// The selection: { rows: [first, last], cols: the columns by their place in the file, in the order shown }; null:
// none (no anchor, or the anchor's column hidden since).
function csvSelection(tab) {
  const a = tab.csvAnchor, b = tab.csvCur, data = tab.doc.csv;
  if (!a || !b || !data) return null;
  const i = data.order.indexOf(a.col), j = data.order.indexOf(b.col), count = data.read.rows.length;
  if (i < 0 || j < 0 || !count) return null;
  const clamp = r => Math.max(0, Math.min(count - 1, r));
  return { rows: [clamp(Math.min(a.row, b.row)), clamp(Math.max(a.row, b.row))], cols: data.order.slice(Math.min(i, j), Math.max(i, j) + 1) };
}
const csvInSelection = (sel, row, col) => !!sel && row >= sel.rows[0] && row <= sel.rows[1] && sel.cols.includes(col);

// The marks of the selection on the cells drawn.
function csvMarkSelection(tab) {
  const sel = csvSelection(tab);
  for (const el of tab.article.querySelectorAll('.mm-csv-row .mm-csv-cell'))
    el.classList.toggle('mm-csv-sel', csvInSelection(sel, +el.parentElement.dataset.r, +el.dataset.c));
}

// Copy as Markdown table: the selection, else every row and shown column, as the view shows them.
function csvCopyMarkdown(tab) {
  const data = tab?.doc.csv;
  if (!data) return;
  const { read, def } = data, sel = csvSelection(tab);
  const cols = sel?.cols ?? data.order, [first, last] = sel?.rows ?? [0, read.rows.length - 1];
  const rows = [];
  for (let r = first; r <= last; r++) rows.push(cols.map(c => { const f = read.rows[r]?.fields[c]; return f ? csvShow(f.text, def.columns[c]).text : ''; }));
  putOnClipboard(csvMarkdownTable(cols.map(c => csvName(read, def, c)), rows, cols.map(c => def.columns[c]?.align === 'right')));
  toast(`Copied ${rows.length} ${rows.length === 1 ? 'row' : 'rows'} as a Markdown table`, true);
}

// The row (below the header kept at the top) and the column in view.
function csvReveal(pane, row, col) {
  const view = pane.active.csv, el = pane.previewEl, count = view.data.read.rows.length;
  const r = view.body.getBoundingClientRect(), p = el.getBoundingClientRect(), h = r.height / count;
  const head = view.body.parentElement.querySelector('.mm-csv-head').getBoundingClientRect().height;
  const top = r.top + row * h, sticky = setting('csvStickyHeader') !== false ? head : 0;
  if (top < p.top + sticky) el.scrollTop -= p.top + sticky - top;
  else if (top + h > p.bottom) el.scrollTop += top + h - p.bottom;
  csvDraw(pane);
  const cell = view.rows.querySelector(`.mm-csv-row[data-r="${row}"] .mm-csv-cell[data-c="${col}"]`);
  if (!cell) return;
  const c = cell.getBoundingClientRect();
  if (c.left < p.left) el.scrollLeft -= p.left - c.left + 8;
  else if (c.right > p.right - 24) el.scrollLeft += c.right - p.right + 32;   // clear of the preview's scroll strip
}

// The keys in the column view: true when one moved the current cell.
function csvKey(pane, e) {
  const tab = pane.active, view = tab?.csv;
  if (!view || e.altKey || e.metaKey || e.target.closest?.('input, textarea, select')) return false;
  const count = view.data.read.rows.length, order = view.data.order;
  if (!count || !order.length) return false;
  const cur = tab.csvCur ?? { row: Math.max(0, view.first + 1), col: order[0] };
  let row = cur.row, at = Math.max(0, order.indexOf(cur.col));
  // A screen of rows (both heights as drawn, zoom included), less the header and a row of overlap.
  const screen = Math.max(1, Math.floor(pane.previewEl.getBoundingClientRect().height / (view.body.getBoundingClientRect().height / count)) - 2);
  const k = e.key, ctrl = e.ctrlKey;
  if (k === 'ArrowDown' && !ctrl) row++;
  else if (k === 'ArrowUp' && !ctrl) row--;
  else if (k === 'ArrowRight' && !ctrl) at++;
  else if (k === 'ArrowLeft' && !ctrl) at--;
  else if (k === 'Tab' && !ctrl) {   // on to the next / previous row at the row's end
    at += e.shiftKey ? -1 : 1;
    if (at >= order.length && row < count - 1) { at = 0; row++; }
    else if (at < 0 && row > 0) { at = order.length - 1; row--; }
  }
  else if (k === 'PageDown' && !ctrl) row += screen;
  else if (k === 'PageUp' && !ctrl) row -= screen;
  else if (k === 'Home') { at = 0; if (ctrl) row = 0; }
  else if (k === 'End') { at = order.length - 1; if (ctrl) row = count - 1; }
  else return false;
  csvSetCell(pane, Math.max(0, Math.min(count - 1, row)), order[Math.max(0, Math.min(order.length - 1, at))], true, e.shiftKey && k !== 'Tab');
  return true;
}

// The right-click in the column view: the column's own items (on a cell or its name), then the view's.
function csvMenu(pane, e) {
  const tab = pane.active;
  if (!tab?.csv) return;
  e.preventDefault();
  const cell = e.target.closest('.mm-csv-cell');
  if (cell) return csvColumnBox(tab.doc, +cell.dataset.c, e.clientX, e.clientY, cell.getBoundingClientRect());
  openContextMenu(csvViewItems(tab.doc), e.clientX, e.clientY);
}

// The view's own items (the right-click beside the columns, More... in a column's box).
function csvViewItems(doc) {
  return [
    { label: 'Show &all columns', run: () => csvShowAll(doc), enabled: doc.csvDef.columns.some(col => col.hidden) },
    { label: 'Column &info', action: 'csv.info' },
    { label: 'Copy as &Markdown table', action: 'csv.copyMarkdown' },
    { label: '&Write the columns in this order...', action: 'csv.writeOrder', params: [false] },
    { label: 'Write the &shown columns in this order...', action: 'csv.writeOrder', params: [true], enabled: doc.csvDef.columns.some(col => col.hidden) },
    '-',
    { label: '&Columns...', action: 'csv.columns' },
    { label: 'Sa&ve definition next to the file', action: 'csv.saveBeside' }];
}

// ---------- A column's box (the right-click on a column) ----------
// A small window at the mouse with that column's settings, as the Columns pane has them; a change shows at once (a
// typed one a moment after the last key). Below them the column's actions and More... (the view's items). Esc or
// Cancel puts the column back as it was; Close, Enter or a click outside keeps it.
const CSV_BOX_TYPES = [['text', 'text'], ['integer', 'integer'], ['decimal', 'decimal'], ['date', 'date / time'], ['boolean', 'boolean'], ['auto', 'auto']];
const CSV_BOX_SIGNS = [['.', '.'], [',', ','], ["'", "'"], [' ', 'space'], ['', 'none']];

let csvBoxAt = null;   // where the box was dragged to last: the next one opens there

// `x`, `y`: the mouse; `cell`: the column's place, which the box opens beside (not over it).
// While it is open its changes are not recorded one by one: closing it (Close, Enter, a click outside, another box)
// records what changed since it opened; Esc records nothing.
let csvBoxPending = null;   // { doc, was }: the box open and the definition when it opened
function csvBoxDone() {
  const p = csvBoxPending;
  csvBoxPending = null;
  if (p) csvRecord(p.doc, p.was, p.doc.csvDef);
}
// How many of a column's values a date pattern is guessed from and tried on.
const CSV_DATE_SAMPLE = 500;

// The options of the Patterns list: a heading, then each pattern with how many values it reads.
function csvDatePatternOptions(values, current) {
  return '<option value="">Patterns...</option>' + csvDateChoices(values, current).map(p =>
    `<option value="${escapeHtml(p.pattern)}">${escapeHtml(p.pattern)}  (${p.guess ? 'guess, ' : ''}reads ${p.reads} of ${p.of})</option>`).join('');
}

function csvColumnBox(doc, c, x, y, cell) {
  csvBoxDone();
  document.querySelector('.mm-csv-box')?.remove();
  const was = JSON.parse(JSON.stringify(doc.csvDef));
  csvBoxPending = { doc, was };
  const box = document.createElement('div');
  box.className = 'mm-csv-box';
  const opts = (list, value) => list.map(([v, t]) => `<option value="${escapeHtml(v)}"${v === (value ?? '') ? ' selected' : ''}>${escapeHtml(t)}</option>`).join('');
  const numeric = t => t === 'integer' || t === 'decimal';
  let timer = 0, noGuess = false;
  // The column's values (the first CSV_DATE_SAMPLE), to guess and try a date pattern on.
  const values = () => csvData(doc, docText(doc)).read.rows.slice(0, CSV_DATE_SAMPLE).map(r => r.fields[c]?.text ?? '');
  // The line under Read as: what the pattern makes of the values (or that no pattern could be guessed).
  const check = () => {
    const line = box.querySelector('.mm-csv-box-check'), input = box.querySelector('[data-f=pattern]');
    if (!line || !input) return;
    const r = noGuess ? { ok: false, text: 'no pattern reads every value' } : csvDateCheck(values(), input.value, box.querySelector('[data-f=local]')?.checked);
    line.textContent = r.text;
    line.classList.toggle('mm-csv-box-bad', !r.ok);
    noGuess = false;
  };
  // Replace marked when it is no regular expression (then not used), with why in its tip.
  const reCheck = () => {
    const input = box.querySelector('[data-f=replace]'), why = input && csvRegexError(input.value);
    if (!input) return;
    input.classList.toggle('mm-csv-box-bad', !!why);
    input.title = why ? `Not a regular expression: ${why}` : 'A regular expression; every match in a value is replaced before the value is read as its type ($1: a group)';
  };

  const draw = () => {
    const data = csvData(doc, docText(doc)), def = doc.csvDef, col = def.columns[c] ?? {}, shown = data.order, at = shown.indexOf(c);   // as applied just now
    const readAs = numeric(col.type)
      ? `<select data-f="decimal" title="Decimal sign">${opts(CSV_BOX_SIGNS.slice(0, 2), col.decimal ?? '.')}</select> <select data-f="group" title="Thousands sign">${opts(CSV_BOX_SIGNS, col.group ?? '')}</select>`
      : col.type === 'date' ? `<input data-f="pattern" value="${escapeHtml(col.pattern ?? 'yyyy-MM-dd')}" title="As written in the file: yyyy yy MM M dd d HH H mm ss, fff a fraction of a second, K the zone (Z, +02:00), 'text' as it is">` +
        `<div class="mm-csv-box-date"><select data-do="pattern" title="Patterns, with how many of the column's values each reads">${csvDatePatternOptions(values(), col.pattern)}</select>` +
        ` <button type="button" data-do="guess" title="Read as filled from the column's values">Guess</button>` +
        ` <label title="A date with its zone (K) shown in Windows' time zone"><input type="checkbox" data-f="local"${col.local ? ' checked' : ''}> Local</label></div>` +
        '<div class="mm-csv-box-check"></div>'
      : '<span class="mm-csv-box-dim">as it is</span>';
    box.innerHTML = `<div class="mm-csv-box-title">${escapeHtml(csvName(data.read, def, c))} <span class="mm-csv-box-dim">column ${c + 1}</span></div>` +
      '<div class="mm-csv-box-grid">' +
      `<label>Name</label><input data-f="name" value="${escapeHtml(col.name ?? '')}" placeholder="${escapeHtml(data.read.names?.[c] ?? `Column ${c + 1}`)}">` +
      `<label>Type</label><div><select data-f="type">${opts(CSV_BOX_TYPES, col.type ?? 'text')}</select></div>` +
      `<label>Quotes</label><div><input class="mm-csv-box-sign" data-f="quote" value="${escapeHtml(col.quote ?? '')}" placeholder="${escapeHtml(def.quote)}" title="Start quote; empty: the file's">` +
        ` <input class="mm-csv-box-sign" data-f="quoteEnd" value="${escapeHtml(col.quoteEnd ?? '')}" placeholder="${escapeHtml(def.quoteEnd ?? def.quote)}" title="End quote; empty: the file's"></div>` +
      `<label>Replace</label><div><input class="mm-csv-box-re" data-f="replace" value="${escapeHtml(col.replace ?? '')}" placeholder="regex" title="A regular expression; every match in a value is replaced before the value is read as its type ($1: a group)">` +
        ` with <input class="mm-csv-box-re" data-f="replaceWith" value="${escapeHtml(col.replaceWith ?? '')}" placeholder="nothing" title="What a match becomes; empty: nothing"></div>` +
      `<label>Read as</label><div>${readAs}</div>` +
      `<label>Format</label><input data-f="format" value="${escapeHtml(col.format ?? '')}" placeholder="${numeric(col.type) ? '#,##0.00' : col.type === 'date' ? 'yyyy-MM-dd' : 'as read'}" title="How the view shows it; empty: as read">` +
      `<label>Align</label><div>${['left', 'right'].map(a => `<label><input type="radio" name="mm-csv-box-align" data-f="align" value="${a}"${(col.align ?? 'left') === a ? ' checked' : ''}> ${a}</label>`).join(' ')}` +
        ` <label><input type="checkbox" data-f="trim"${col.trim ? ' checked' : ''}> Trim</label></div>` +
      `<label>Width</label><div><input class="mm-csv-box-num" type="number" min="1" data-f="width" value="${col.width ?? ''}" placeholder="${data.widths[c]}" title="In characters; empty: as wide as its longest value">` +
        ` <label><input type="checkbox" data-f="shown"${col.hidden ? '' : ' checked'}${!col.hidden && shown.length < 2 ? ' disabled' : ''}> Shown</label></div>` +
      '</div><div class="mm-csv-box-actions">' +
      `<button type="button" data-do="left" title="Move left"${at > 0 ? '' : ' disabled'}>&lt;</button>` +
      `<button type="button" data-do="right" title="Move right"${at >= 0 && at < shown.length - 1 ? '' : ' disabled'}>&gt;</button>` +
      '<button type="button" data-do="fit" title="Size to its longest value">Fit</button>' +
      `<button type="button" data-do="hide"${col.hidden || shown.length < 2 ? ' disabled' : ''}>Hide</button>` +
      '<button type="button" data-do="info" title="Column info: every column">Info</button>' +
      '<button type="button" data-do="more">More...</button></div>' +
      '<div class="mm-csv-box-bar"><button type="button" data-do="close">Close</button><button type="button" data-do="cancel" title="The column as it was (Esc)">Cancel</button></div>';
    check();
    reCheck();
  };

  // A value set: the column changed and shown at once (typing: a moment after the last key).
  const set = (el, later) => {
    const f = el.dataset.f;
    const change = () => csvChange(doc, def => {
      const col = def.columns[c];
      if (f === 'shown') { if (el.checked) delete col.hidden; else col.hidden = true; }
      else if (f === 'trim' || f === 'local') { if (el.checked) col[f] = true; else delete col[f]; }
      else if (f === 'width') { const n = parseInt(el.value, 10); if (n > 0) col.width = n; else delete col.width; }
      else if (f === 'name' || el.value !== '' || ['type', 'align', 'decimal', 'group'].includes(f)) col[f] = el.value;
      else delete col[f];
      if (f === 'type') {   // its defaults: numbers and dates at the right, a decimal sign, a date pattern
        col.align = numeric(el.value) || el.value === 'date' ? 'right' : 'left';
        if (numeric(el.value)) { col.decimal ??= '.'; col.group ??= ''; }
        if (el.value === 'date') col.pattern ??= csvGuessDate(values()) ?? 'yyyy-MM-dd';
      }
    });
    clearTimeout(timer);
    if (later) timer = setTimeout(change, 400);
    else { change(); if (f === 'type' || f === 'shown') { draw(); box.querySelector(`[data-f="${f}"]`)?.focus(); } }
  };
  box.addEventListener('input', e => { if (e.target.matches('input:not([type=checkbox])')) { set(e.target, true); if (e.target.dataset.f === 'pattern') check(); if (e.target.dataset.f === 'replace') reCheck(); } });
  box.addEventListener('change', e => {
    if (e.target.dataset.do !== 'pattern' || !e.target.value) return;
    const input = box.querySelector('[data-f=pattern]');
    input.value = e.target.value;   // a pattern chosen: into Read as
    set(input, false);
    draw();
    box.querySelector('[data-f=pattern]').focus();
  });
  box.addEventListener('change', e => { if (e.target.dataset.f === 'local') check(); });
  box.addEventListener('change', e => { if (e.target.dataset.f && (e.target.tagName === 'SELECT' || e.target.type === 'checkbox' || e.target.type === 'radio')) set(e.target, false); });

  const close = keep => {
    clearTimeout(timer);
    removeEventListener('pointerdown', outside, true);
    if (!keep) { csvBoxPending = null; csvApply(doc, was, { record: false }); if (typeof tellColumnsPane === 'function') tellColumnsPane(); }
    else csvBoxDone();   // recorded once, as it is when the box closes
    box.remove();
  };
  const flush = () => { const typed = box.querySelector('input:focus:not([type=checkbox])'); if (typed) { clearTimeout(timer); set(typed, false); } };
  box.addEventListener('click', e => {
    const what = e.target.closest('button')?.dataset.do;
    if (!what) return;
    flush();
    if (what === 'close') return close(true);
    if (what === 'cancel') return close(false);
    if (what === 'left' || what === 'right') csvMoveBy(doc, c, what === 'left' ? -1 : 1);
    if (what === 'fit') csvSizeToLongest(doc, c);
    if (what === 'guess') {   // Read as filled from the values; nothing changed when no pattern reads them all
      const input = box.querySelector('[data-f=pattern]'), g = csvGuessDate(values());
      if (g) { input.value = g; set(input, false); }
      draw();
      if (!g) { noGuess = true; check(); }
      return box.querySelector('[data-f=pattern]').focus();
    }
    if (what === 'hide') csvHide(doc, c);
    if (what === 'info') { close(true); return showColumnInfo(doc); }
    if (what === 'more') { const r = e.target.getBoundingClientRect(); close(true); return openPopupMenu(csvViewItems(doc), r.left, r.bottom); }
    draw();
  });
  box.addEventListener('keydown', e => {
    e.stopPropagation();   // the box's keys, not the window's
    if (e.key === 'Escape') { e.preventDefault(); close(false); }
    else if (e.key === 'Enter' && !e.target.matches('button')) { e.preventDefault(); flush(); close(true); }
  });
  const outside = e => { if (!box.contains(e.target)) { flush(); close(true); } };
  addEventListener('pointerdown', outside, true);

  draw();
  document.body.append(box);
  const w = box.offsetWidth, h = box.offsetHeight;
  let left = x, top = y;
  if (csvBoxAt) ({ left, top } = csvBoxAt);
  else if (cell && cell.right + 12 + w <= innerWidth) left = cell.right + 12;
  else if (cell && cell.left - 12 - w >= 0) left = cell.left - 12 - w;
  const place = (l, t) => {
    box.style.left = Math.max(4, Math.min(l, innerWidth - w - 4)) + 'px';
    box.style.top = Math.max(4, Math.min(t, innerHeight - h - 4)) + 'px';
  };
  place(left, top);
  // Its title is a handle: dragged, the box moves (and the next one opens there).
  box.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !e.target.closest('.mm-csv-box-title')) return;
    e.preventDefault();
    const dx = e.clientX - box.offsetLeft, dy = e.clientY - box.offsetTop, title = e.target.closest('.mm-csv-box-title');
    title.setPointerCapture(e.pointerId);
    const move = ev => place(ev.clientX - dx, ev.clientY - dy);
    const up = () => {
      title.removeEventListener('pointermove', move);
      title.removeEventListener('pointerup', up);
      csvBoxAt = { left: box.offsetLeft, top: box.offsetTop };
    };
    title.addEventListener('pointermove', move);
    title.addEventListener('pointerup', up);
  });
  box.querySelector('[data-f=type]').focus();
}

// ---------- Column info (3.8) ----------
// Per column: its name, type, longest and shortest value, how many are empty, how many do not fit its type.
function csvColumnInfo(data) {
  const { read, def } = data;
  return data.widths.map((_, c) => {
    let longest = '', shortest = null, empty = 0, bad = 0;
    for (const r of read.rows) {
      const v = r.fields[c]?.text ?? '';
      if (!v.trim()) { empty++; continue; }
      if (v.length > longest.length) longest = v;
      if (shortest === null || v.length < shortest.length) shortest = v;
      if (!csvShow(v, def.columns[c]).ok) bad++;
    }
    return { name: csvName(read, def, c), type: def.columns[c]?.type ?? 'text', longest, shortest: shortest ?? '', empty, bad };
  });
}

function showColumnInfo(doc) {
  if (!doc?.csv) return;
  const info = csvColumnInfo(doc.csv), cut = s => s.length > 40 ? s.slice(0, 40) + '...' : s;
  const dialog = document.createElement('dialog');
  dialog.className = 'mm-csv-info';
  dialog.innerHTML = `<h3>Column info: ${escapeHtml(docName(doc))} (${doc.csv.read.rows.length.toLocaleString()} rows)</h3>` +
    '<div class="mm-csv-info-list"><table><thead><tr><th>#</th><th>Name</th><th>Type</th><th>Longest</th><th>Shortest</th><th>Empty</th><th>Do not fit</th></tr></thead><tbody>' +
    info.map((i, c) => `<tr><td>${c + 1}</td><td>${escapeHtml(i.name)}</td><td>${i.type === 'date' ? 'date / time' : i.type}</td>` +
      `<td title="${escapeHtml(i.longest)}">${i.longest.length}: ${escapeHtml(cut(i.longest))}</td><td title="${escapeHtml(i.shortest)}">${i.shortest.length}: ${escapeHtml(cut(i.shortest))}</td>` +
      `<td>${i.empty}</td><td${i.bad ? ' class="mm-csv-info-bad"' : ''}>${i.bad}</td></tr>`).join('') +
    '</tbody></table></div><div class="mm-csv-info-bar"><button type="button" value="close">Close</button></div>';
  dialog.querySelector('button').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}

// ---------- Writing the order to the editor (3.6) ----------
// Every row (and the header line) rewritten in the shown order, each field's text and quotes as they are, as one undo
// step; `withoutHidden`: the hidden columns left out. The other lines before the data stay. Asks first.
async function csvWriteOrder(doc, withoutHidden) {
  if (!doc?.csvDef) return;
  const data = csvData(doc, docText(doc)), { read, def, text } = data;
  const slots = withoutHidden ? data.order : data.slots;
  const same = slots.length === data.widths.length && slots.every((c, i) => c === i);
  if (same) return toast('The columns are in the order of the file already.', true);
  const hidden = data.slots.length - data.order.length;
  if (!await confirmBox(`Rewrite every row of ${docName(doc)} in the order shown${withoutHidden && hidden ? `, without the ${hidden} hidden column${hidden === 1 ? '' : 's'}` : ''}? ` +
    'One undo step; the file changes when saved.')) return;
  const dl = def.delimiter || ',';
  // A row's fields from its first to its last, in the new order (a field it does not have: empty).
  const rewrite = fields => slots.map(c => fields[c] ? text.slice(fields[c].start, fields[c].end) : '').join(dl);
  const edits = [];
  const header = def.header > 0 ? read.pre[def.header - 1] : null;
  if (header) {
    const fields = csvRow(text, header.start, def, () => [def.quote ?? '', def.quoteEnd ?? def.quote ?? '']).fields;
    edits.push([fields[0].start, fields[fields.length - 1].end, rewrite(fields)]);
  }
  for (const r of read.rows) if (r.fields.length) edits.push([r.fields[0].start, r.fields[r.fields.length - 1].end, rewrite(r.fields)]);
  let out = '', at = 0;
  for (const [from, to, by] of edits) { out += text.slice(at, from) + by; at = to; }
  out += text.slice(at);
  // The columns follow: the definition in the file's new order, the order unset.
  const columns = slots.map(c => { const col = { ...(def.columns[c] ?? { name: csvName(read, def, c), type: 'text' }) }; delete col.order; return col; });
  const tab = panes[state.activePane].active?.doc === doc ? panes[state.activePane].active : tabsOf(doc)[0];
  if (!doc.cmDoc) { state.activePane = paneOf(tab).index; await setMode('split'); }   // the editor holds the undo step
  const cd = doc.cmDoc;
  cd.replaceRange(out, CodeMirror.Pos(cd.firstLine(), 0), CodeMirror.Pos(cd.lastLine(), cd.getLine(cd.lastLine()).length), 'csvOrder');
  csvApply(doc, { ...def, columns }, { record: false });   // recorded as itself (csv.writeOrder)
  if (typeof tellColumnsPane === 'function') tellColumnsPane();
}

appAction('csv.info', { title: 'Column info', hint: 'Per column of the CSV: its type, longest and shortest value, how many are empty and how many do not fit', group: 'view',
  enabled: () => !!activeDoc()?.csv, run: () => showColumnInfo(activeDoc()) });
appAction('csv.copyMarkdown', { title: 'Copy as Markdown table', hint: 'The selected cells of the column view (none: the whole table) as a Markdown table, the shown columns in their order, onto the active clipboard', group: 'edit',
  enabled: () => !!activeTab()?.csv, run: () => csvCopyMarkdown(activeTab()) });
// The definition from a macro or a key (docs/plans/executed/PLAN-csv-definition-in-macros.md): the active document's,
// when it is read as CSV; each step applies at once, as Apply does. A mistake stops a macro (MacroError), else a message.
async function csvDefinitionStep(action, values, ctx) {
  const doc = activeDoc();
  const fail = why => {
    if (ctx.from === 'macro' && typeof MacroError === 'function') throw new MacroError(why);
    toast(why[0].toUpperCase() + why.slice(1) + '.', true);
  };
  if (!doc || doc.language !== 'csv') return fail('the document is not read as CSV (setLanguage "csv" or csv.toggle first)');
  const text = docText(doc).replace(/\r\n?/g, '\n');
  if (!doc.csvDef) await csvLoad(doc, text);
  const r = csvStep(doc.csvDef, action, values, text);
  if (r.error) return fail(r.error);
  csvApply(doc, r.def, { record: false });   // the action is recorded as itself
  if (typeof tellColumnsPane === 'function') tellColumnsPane();
}
for (const [action, title, hint] of [
  ['delimiter', 'CSV: delimiter', 'The delimiter (csv.delimiter ";"; a tab: "\\t"), and "trim" or "notrim": spaces around values dropped or kept'],
  ['firstDataLine', 'CSV: first data line', 'The line the data starts on, 1-based (csv.firstDataLine 2); the lines above it are not data'],
  ['header', 'CSV: header line', 'The line with the column names, 1-based, 0: none (csv.header 1); on or below the first data line, the data starts after it'],
  ['quote', 'CSV: quote', 'The quote (csv.quote "\\""), or the start and end quote (csv.quote "[" "]"); "": no quotes'],
  ['escape', 'CSV: escape', 'A quote inside quotes: "double", "char" and the character (csv.escape "char" "\\\\"), or "none"'],
  ['column', 'CSV: column settings', 'A column by its place or name, then attributes and values: csv.column 1 "name" "Id" "type" "integer"'],
  ['columnOrder', 'CSV: column order', 'Every column once, by place or name, in the order to show them: csv.columnOrder 3 1 2'],
])
  appAction('csv.' + action, { title, hint, group: 'view', enabled: () => activeDoc()?.language === 'csv',
    run: (values, ctx) => csvDefinitionStep(action, values, ctx) });

appAction('csv.writeOrder', { title: 'Write the columns in this order', hint: 'Every row of the text rewritten in the order of the column view, as one undo step; asks first', group: 'edit',
  variants: [[false], [true]], variantTitles: { false: 'Write the columns in this order', true: 'Write the shown columns in this order (without the hidden ones)' },
  enabled: () => !!activeDoc()?.csvDef && activeDoc()?.language === 'csv', run: ([withoutHidden = false] = []) => csvWriteOrder(activeDoc(), !!withoutHidden) });

// A double click on a cell: the editor's cursor at that character of the field (previewjump.js previewToEditor).
function csvSourceAt(tab, e) {
  const cell = e.target.closest?.('.mm-csv-row .mm-csv-cell');
  const data = tab.doc.csv;
  if (!cell || !data) return null;
  const row = data.read.rows[+cell.parentElement.dataset.r], f = row?.fields[+cell.dataset.c];
  if (!f) {   // a cell the row has no field for: the end of the row
    const last = row?.fields[row.fields.length - 1];
    if (!last) return null;
    const pos = csvPos(data.text, last.end);
    return { from: pos, to: pos };
  }
  const { def } = data, col = def.columns[+cell.dataset.c];
  let pos = f.start;
  // Shown as in the file: the character clicked, counting an escaped quote as one.
  if (cell.textContent === f.text) {
    const caret = document.caretPositionFromPoint?.(e.clientX, e.clientY);
    const k = caret && cell.contains(caret.offsetNode) ? caret.offset : 0;
    const q = col?.quote ?? def.quote ?? '', qe = col?.quoteEnd ?? col?.quote ?? def.quoteEnd ?? q;
    if (f.quoted) pos += q.length;
    const text = data.text;
    for (let i = 0; i < k && pos < f.end; i++)
      if (def.escape === 'double' && qe && text.startsWith(qe + qe, pos)) pos += 2 * qe.length;
      else if (def.escape === 'char' && def.escapeChar && qe && text.startsWith(def.escapeChar + qe, pos)) pos += def.escapeChar.length + qe.length;
      else pos++;
  }
  const at = csvPos(data.text, pos);
  return { from: at, to: at };
}

// A text offset as an editor place (the text has \n line ends, as docText gives it); no editor needed yet.
function csvPos(text, index) {
  let line = 0, start = 0;
  for (let i = text.indexOf('\n'); i >= 0 && i < index; i = text.indexOf('\n', i + 1)) { line++; start = i + 1; }
  return { line, ch: index - start };
}
