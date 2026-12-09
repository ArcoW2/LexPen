'use strict';
// The ribbon (docs/plans/executed/PLAN-ribbon.md): tabs of named groups of buttons, each button an action as its menu item
// is (ribbon.json: yours, else the shipped one; RibbonFile.cs). Shown as the setting commandBar says: "menu" (no
// ribbon), "ribbon" (its tab names in the top bar in the menus' place, its buttons under it) or "both" (under the
// menus, its tab names in a row of their own). A button is large (icon above its label, the full height) or small
// (icon and label, a third of it); up to three small ones stack in a column, or one above or under a large one (that
// a row shorter). A group may have an action in each
// bottom corner. An action with variants is a split button: its arrow (and its right-click) lists them. Alt with the
// ribbon only shows key tips (setting altOpens). The ribbon changes only in its change mode: dragging (also from
// F1's list), right-click, "New...", Ctrl+Z; every change is written to your ribbon.json at once.

// ---------- State ----------
const rb = {
  model: null,        // { tabs: [{ name, groups: [{ name, corners: { left, right }, items }] }] }
  user: false,        // your ribbon.json is in use
  tab: null,          // the tab shown: its name
  changing: false,    // change mode
  undo: [],           // the model before each change (change mode)
  tips: 0,            // key tips: 0 off, 1 the tabs', 2 the shown tab's buttons'
  typed: '',          // the first letter of a two-letter tip
  altAlone: false,    // Alt pressed with no other key yet
  menus: false,       // the menus shown in the tab names' place (altOpens menu)
  els: null,
};

const rbCall = item => [item.action, ...(item.params ?? [])];
// A button's name as text (the list of groups that do not fit, Customize): its label, or the action's title when the
// label is only spaces and line breaks (a button drawn without one, its icon alone).
const rbName = item => item.label?.trim() ? item.label : actionTitle(item.action, item.params ?? []);
// A previewer (docs/plans/56-PLAN-preview-handler.md 3.11) shows the ribbon's Preview tab alone, without tab names,
// whatever commandBar says; LexPen's windows show that tab only while the ribbon is changed.
const rbPreviewer = () => typeof previewer !== 'undefined' && !!previewer;
const rbTabShown = t => rbPreviewer() ? !!t.previewer : !t.previewer || rb.changing;
const rbMode = () => rbPreviewer() ? 'previewer' : ['ribbon', 'both'].includes(setting('commandBar')) ? setting('commandBar') : 'menu';
const rbNamesInTop = () => ['ribbon', 'previewer'].includes(rbMode());   // the tab names in the top bar, else a row of their own
const rbShown = () => rbMode() !== 'menu' && !!rb.model;
const rbTabIndex = () => Math.max(0, rb.model?.tabs.findIndex(t => t.name === rb.tab) ?? 0);
const ribbonChanging = () => rb.changing;

async function loadRibbon() {
  const r = await host('ribbon').catch(() => null);
  if (!r) return;
  rb.model = r.ribbon;
  rb.user = !!r.user;
  if (r.problems?.length) toast('ribbon.json: ' + r.problems.join(' '), true);
  renderRibbon();
}
events.ribbon = () => { if (!rb.changing) loadRibbon(); };   // changed in another window

// The ribbon's elements: its tab names in the top bar (ribbon only), the ribbon under the top bar.
function rbElements() {
  if (rb.els) return rb.els;
  const header = document.querySelector('.mm-toolbar');
  const top = Object.assign(document.createElement('nav'), { className: 'mm-rb-tabs mm-rb-tabs-top' });
  header.querySelector('.mm-menubar').after(top);
  const el = Object.assign(document.createElement('div'), { className: 'mm-ribbon' });
  el.innerHTML = '<nav class="mm-rb-tabs mm-rb-tabs-row"></nav><div class="mm-rb-bodies"></div>' +
    '<div class="mm-rb-grip-h" title="Drag: the ribbon lower or higher (up past its lowest: only when wanted); double click: the full height"></div>';
  header.after(el);
  rb.els = { top, el, row: el.querySelector('.mm-rb-tabs-row'), bodies: el.querySelector('.mm-rb-bodies') };
  const grip = el.querySelector('.mm-rb-grip-h');
  grip.addEventListener('pointerdown', rbGripDown);
  grip.addEventListener('dblclick', () => setSetting('ribbonRow', RB_ROW_FULL));
  for (const tabs of [top, el.querySelector('.mm-rb-tabs-row')]) tabs.addEventListener('pointerdown', rbTabsDown);
  for (const box of [top, el]) {
    box.addEventListener('mousedown', e => { if (!rb.changing && e.target.closest('button')) e.preventDefault(); });   // the focus stays in the document
    box.addEventListener('click', rbClick);
    box.addEventListener('contextmenu', rbContext);
    box.addEventListener('dragstart', rbDragStart);
    box.addEventListener('dragover', rbDragOver);
    box.addEventListener('dragleave', e => { if (!e.currentTarget.contains(e.relatedTarget)) rbMarkDrop(null); });
    box.addEventListener('drop', rbDrop);
    box.addEventListener('dragend', rbDragEnd);
  }
  new ResizeObserver(() => rbOverflow()).observe(el);
  return rb.els;
}

// ---------- Drawing ----------
function renderRibbon() {
  const mode = rbMode();
  // Menu only while changing it: change mode ends (every change is written at once: nothing to keep).
  if (mode === 'menu' && rb.changing) return rbChangeMode(false);
  document.body.dataset.commandBar = mode;
  if (!rb.model) return;
  const { top, el, row, bodies } = rbElements();
  el.hidden = mode === 'menu';
  // A previewer: its tab names in the top bar, as with the ribbon only, when it has more than one preview tab.
  top.hidden = mode === 'previewer' ? rb.model.tabs.filter(t => t.previewer).length < 2 : mode !== 'ribbon';
  row.hidden = mode !== 'both';
  document.body.classList.toggle('mm-rb-changing', rb.changing);
  el.classList.toggle('mm-rb-names', setting('ribbonGroupNames') !== false);
  el.style.setProperty('--rb-ch', (Number(setting('ribbonLabelWidth')) || 24) + 'ch');
  const tabs = rb.model.tabs;
  if (!tabs.some(t => t.name === rb.tab && rbTabShown(t)))
    rb.tab = (tabs.find(t => t.name === setting('ribbonTab') && rbTabShown(t)) ?? tabs.find(rbTabShown))?.name ?? null;
  const tabsHtml = tabs.map((t, ti) => !rbTabShown(t) ? '' : `<button class="mm-rb-tab${t.name === rb.tab ? ' mm-on' : ''}${t.previewer ? ' mm-rb-tab-previewer' : ''}" data-tab="${ti}"` +
    `${rb.changing ? ' draggable="true"' : ''}${t.previewer ? ' title="A preview tab: only in the previewer (Explorer\'s preview pane). Right-click: its height"' : ''} tabindex="-1">${escapeHtml(t.name)}</button>`).join('') +
    (rb.changing ? '<button class="mm-rb-tab mm-rb-new" data-new-tab tabindex="-1">New...</button>' : '');
  (rbNamesInTop() ? top : row).innerHTML = tabsHtml;
  (rbNamesInTop() ? row : top).innerHTML = '';
  // Every tab's groups (one shown): a tab name dragged over shows its tab without taking away the dragged button. A tab
  // not shown here (the Preview tab, the others in a previewer): no groups.
  bodies.innerHTML = tabs.map((t, ti) => `<div class="mm-rb-body" data-body="${ti}" data-rows="${ribbonRows(t)}"${t.name === rb.tab ? '' : ' hidden'}>` +
    (rbTabShown(t) ? t.groups.map((g, gi) => rbGroupHtml(ti, gi, g, ribbonRows(t))).join('') : '') +
    (rb.changing ? `<div class="mm-rb-group mm-rb-new-group" data-new-group="${ti}"><div class="mm-rb-cols"><i>New...</i></div></div>` : '') +
    '</div>').join('') +
    `<button class="mm-rb-more" hidden tabindex="-1" title="The groups that do not fit">&gt;&gt;</button>` +
    (rb.changing ? '<button class="mm-rb-done" tabindex="-1" title="End changing the ribbon (Esc); Ctrl+Z takes the last change back">Done</button>' : '') +
    '<button class="mm-rb-collapse" tabindex="-1"></button>';
  rbApplyHeight();
  rbApplyShow();
  if (rb.tips) rbShowTips();
  rbRefresh();
  rbOverflow();
}

function rbGroupHtml(ti, gi, g, rows) {
  const cols = ribbonColumns(g.items, rows).map(c => {
    if (c.kind === 'divider') return `<div class="mm-rb-div" data-path="${ti}.${gi}.${c.i}"${rb.changing ? ' draggable="true"' : ''}></div>`;
    if (c.kind === 'large') {   // alone, or with a small one above or under it
      const html = c.items.map(({ item, i }) => rbButtonHtml(`${ti}.${gi}.${i}`, item, item.size === 'large' ? 'large' : 'small')).join('');
      return c.items.length > 1 ? `<div class="mm-rb-col mm-rb-col-large">${html}</div>` : html;
    }
    return `<div class="mm-rb-col">${c.items.map(({ item, i }) => rbButtonHtml(`${ti}.${gi}.${i}`, item, 'small')).join('')}</div>`;
  }).join('');
  const corner = side => {
    const k = ribbonCorner(g.corners?.[side]), c = k?.call;
    if (!c && !rb.changing) return '';
    const title = c ? rbTip(c, rbDropDown(c[0], k.open)) : `The ${side} corner: drop an action here`;
    return `<button class="mm-rb-corner mm-rb-${side}${c ? '' : ' mm-rb-empty'}${c && rbDropDown(c[0], k.open) ? ' mm-rb-drop-down' : ''}" data-corner="${ti}.${gi}.${side}"${c && rb.changing ? ' draggable="true"' : ''} title="${escapeHtml(title)}" tabindex="-1"></button>`;
  };
  return `<div class="mm-rb-group" data-group="${ti}.${gi}" title="${setting('ribbonGroupNames') === false ? escapeHtml(g.name) : ''}">` +
    (rb.changing ? `<span class="mm-rb-grip" draggable="true" data-grip="${ti}.${gi}" title="Drag the group; right-click: rename, remove"></span>` : '') +
    `<div class="mm-rb-cols">${cols}</div><div class="mm-rb-name">${corner('left')}<span>${escapeHtml(g.name)}</span>${corner('right')}</div></div>`;
}

// The icon has a drawing for the parameter itself (Previous, a panel): no number on it.
const rbOwnDrawing = call => call[0] === 'panel' || !!RIBBON_ICONS.buttons[call.join(' ')];

// A button's or corner's tooltip: its title and key, and on a line under it what it does (the action's hint); one
// that opens a drop-down says so.
function rbTip(call, dropDown = false) {
  const hint = actionDef(call[0])?.hint;
  return withKey(actionTitle(call[0], call.slice(1)), ...call) + (dropDown ? ' (drop-down)' : '') + (hint ? '\n' + hint : '');
}

function rbButtonHtml(path, item, size) {
  const call = rbCall(item), def = actionDef(item.action);
  if (!def) return rb.changing ? `<button class="mm-rb-btn mm-rb-${size} mm-rb-missing" data-path="${path}" draggable="true" title="No action ${escapeHtml(item.action)} (drag it off to remove it)" tabindex="-1">?</button>` : '';
  const title = actionTitle(item.action, item.params ?? []), label = item.label || title;
  const icon = ribbonIcon(call, size) ?? `<span class="mm-rb-letter">${escapeHtml(label.trim()[0] ?? '?')}</span>`;
  const list = rbHasList(item), arrow = '<span class="mm-rb-arrow" data-arrow title="Its list"></span>', mark = item.params?.length && !rbOwnDrawing(call) ? `<span class="mm-rb-mark">${escapeHtml(String(item.params[0]))}</span>` : '';
  return `<button class="mm-rb-btn mm-rb-${size}" data-path="${path}" data-call="${escapeHtml(JSON.stringify(call))}"${rb.changing ? ' draggable="true"' : ''} title="${escapeHtml(rbTip(call, rbDropDown(item.action, item.open)))}" tabindex="-1">` +
    `<span class="mm-rb-icon">${icon}${mark}<span class="mm-rb-badge" hidden></span></span>` +
    // With a list, a split button: the arrow a part of its own that opens it (a large button's: a row under the label).
    `<span class="mm-rb-text"><span class="mm-rb-label">${escapeHtml(label)}</span>${list && size !== 'large' ? arrow : ''}</span>${list && size === 'large' ? arrow : ''}</button>`;
}

// ---------- State of the buttons: pressed, greyed out, the clipboard badge ----------
let rbRefreshFrame = 0;
const rbRefreshSoon = () => { if (rbShown() && !rbRefreshFrame) rbRefreshFrame = requestAnimationFrame(() => { rbRefreshFrame = 0; rbRefresh(); }); };
function rbRefresh() {
  if (!rbShown()) return;
  const body = rb.els.bodies.querySelector(`[data-body="${rbTabIndex()}"]`);
  for (const b of body?.querySelectorAll('.mm-rb-btn[data-call]') ?? []) {
    const [name, ...params] = JSON.parse(b.dataset.call), def = appActions.get(name);
    // On by itself (auto: Hex for a binary file), not chosen: a dotted line, not lit.
    const auto = !!def?.auto?.(params);
    b.classList.toggle('mm-on', !auto && !!def?.checked?.(params));
    b.classList.toggle('mm-auto', auto);
    b.classList.toggle('mm-off', !rb.changing && (!actionAvailable(name, params) && !rbListOnly({ action: name, params }) || rbListAllOff(name, params)));
    const badge = b.querySelector('.mm-rb-badge');
    const n = name === 'pasteClip' && !params.length ? clips.active : 0;
    badge.hidden = !n;
    badge.textContent = n || '';
  }
}
for (const type of ['focusin', 'mouseup', 'keyup']) addEventListener(type, rbRefreshSoon, true);
// The panels' checks need the windows of their own (docks.js), asked now and then.
setInterval(() => { if (rbShown() && typeof refreshPanelsOpen === 'function') refreshPanelsOpen().then(rbRefreshSoon); }, 2000);

// ---------- The height, and only when wanted (docs/plans/executed/PLAN-ribbon-height-and-collapse.md) -------
// The row height (Layout: ribbonRow, per window) as the sizes CSS reads (ribbonmodel.js ribbonSizes).
function rbApplyHeight(row = setting('ribbonRow')) {
  const s = ribbonSizes(row), st = rb.els.el.style;
  for (const [k, v] of [['--rb-r', s.row], ['--rb-sp', s.sp], ['--rb-f', s.f], ['--rb-lh', s.lineHeight], ['--rb-ar', s.arrowRow], ['--rb-li', s.largeIcon], ['--rb-li2', s.sharedIcon]])
    st.setProperty(k, v);
}
// The grip dragged: the height live, kept when let go; up past the lowest (20 px more): only when wanted, the height
// as it was before the drag.
function rbGripDown(e) {
  if (e.button !== 0) return;
  e.preventDefault();
  const grip = e.currentTarget, y0 = e.clientY, row0 = ribbonSizes(setting('ribbonRow')).row;
  const scale = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ui-scale')) || 1;
  let row = row0, past = false;
  grip.setPointerCapture(e.pointerId);
  grip.classList.add('mm-on');
  const move = ev => {
    const want = row0 + (ev.clientY - y0) / (3 * scale);
    past = want < RB_ROW_LOWEST - 20 / 3;
    row = ribbonSizes(want).row;
    rbApplyHeight(row);
    rbOverflow();
  };
  const up = () => {
    for (const [t, f] of [['pointermove', move], ['pointerup', up], ['pointercancel', up]]) grip.removeEventListener(t, f);
    grip.classList.remove('mm-on');
    if (past) { rbApplyHeight(row0); setSetting('ribbonShow', 'onDemand'); }
    else if (row !== row0) setSetting('ribbonRow', row);
  };
  for (const [t, f] of [['pointermove', move], ['pointerup', up], ['pointercancel', up]]) grip.addEventListener(t, f);
}

// Only when wanted (Layout: ribbonShow "onDemand"): the tab names stay, the buttons slide down over the document when
// wanted (rbSlide). Not while the ribbon is changed (change mode, Customize): then always.
const rbOnDemand = () => setting('ribbonShow') === 'onDemand' && !rb.changing && !rb.customizing && !rbPreviewer();   // a previewer: no tab names to bring it down
const RB_CHEVRON = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 10l4.5-4.5 4.5 4.5"/></svg>';
const RB_PIN = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2h4M7 2v4.5L4.5 9.5h7L9 6.5V2M8 9.5V14"/></svg>';
function rbApplyShow() {
  const on = rbOnDemand();
  if (!on) rb.down = false;
  rb.els.el.classList.toggle('mm-rb-on-demand', on);
  rb.els.el.classList.toggle('mm-rb-down', on && !!rb.down);
  const b = rb.els.bodies.querySelector('.mm-rb-collapse');
  if (b) {
    b.innerHTML = on ? RB_PIN : RB_CHEVRON;
    b.title = withKey(on ? 'Always show the ribbon' : 'Show the ribbon only when wanted', 'ribbon.onDemand');
  }
}
function rbSlide(down) {
  if (!rbOnDemand() || !!rb.down === down) return;
  rb.down = down;
  rbApplyShow();
  if (down) { rbRefresh(); rbOverflow(); }
}
// A drag down from the tab names: that tab (or the one shown) slides down; the click that ends the press is not a
// click on the tab then.
function rbTabsDown(e) {
  rb.skipTabClick = false;
  if (e.button !== 0 || !rbOnDemand() || rb.down) return;
  const y0 = e.clientY, tab = e.target.closest('[data-tab]');
  const move = ev => {
    if (ev.clientY - y0 < 6) return;
    off();
    if (tab) rbShowTab(+tab.dataset.tab);
    rbSlide(true);
    rb.skipTabClick = true;
  };
  const off = () => { removeEventListener('pointermove', move, true); removeEventListener('pointerup', off, true); };
  addEventListener('pointermove', move, true);
  addEventListener('pointerup', off, true);
}
// Slid down, it goes up again: a choice made in a list from it, Esc, a press outside it, a key in the document.
addEventListener('pointerdown', e => {
  if (rb.down && e.target instanceof Element && !e.target.closest('.mm-ribbon, .mm-rb-tabs-top, .mm-dropdown, dialog')) rbSlide(false);
}, true);
addEventListener('click', e => {
  if (rb.down && e.target instanceof Element && e.target.closest('.mm-dropdown button'))
    setTimeout(() => { if (!menuBar.levels.length) rbSlide(false); }, 50);   // a submenu opened: still choosing
}, true);
addEventListener('keydown', e => {
  if (!rb.down || rb.tips || menuBar.levels.length || ['Alt', 'Control', 'Shift', 'Meta'].includes(e.key)) return;
  if (e.key === 'Escape' && e.defaultPrevented) return;   // Esc closed a list from it (menus.js): the ribbon stays
  rbSlide(false);
}, true);

// ---------- Overflow: the groups that do not fit go into ">>" ----------
function rbOverflow() {
  if (!rbShown() || rb.changing) return;
  const body = rb.els.bodies.querySelector(`[data-body="${rbTabIndex()}"]`), more = rb.els.bodies.querySelector('.mm-rb-more');
  if (!body || !more) return;
  const groups = [...body.querySelectorAll('.mm-rb-group')];
  for (const g of groups) g.hidden = false;
  more.hidden = true;
  const collapse = rb.els.bodies.querySelector('.mm-rb-collapse');
  const room = () => rb.els.bodies.clientWidth - (more.hidden ? 0 : more.offsetWidth + 4) - (collapse ? collapse.offsetWidth + 8 : 0);
  const used = () => groups.filter(g => !g.hidden).reduce((w, g) => w + g.offsetWidth, 0);
  for (let i = groups.length - 1; i > 0 && used() > room(); i--) { groups[i].hidden = true; more.hidden = false; }
}

function rbOverflowItems() {
  const ti = rbTabIndex(), tab = rb.model.tabs[ti];
  const body = rb.els.bodies.querySelector(`[data-body="${ti}"]`);
  return [...body.querySelectorAll('.mm-rb-group[hidden]')].map(el => {
    const g = tab.groups[+el.dataset.group.split('.')[1]];
    return { label: g.name.replace(/&/g, '&&'), sub: g.items.filter(it => it !== 'divider' && actionDef(it.action))
      .map(it => ({ label: rbName(it).replace(/&/g, '&&'), action: it.action, params: it.params ?? [] })) };
  });
}

// ---------- Split buttons: an action's variants ----------
// A button lists: its action's variants (without a parameter of its own), or an action's own list (Toggle bookmark:
// the numbered ones). Only a list: the action needs a parameter (Line numbers, Select a block): a click lists too.
const RB_LISTS = {
  bookmarkToggleFree: () => loadEditor().then(async () => [
    { label: '&Toggle bookmark', fill: () => bookmarkItems('toggle') }, { label: '&Go to bookmark', fill: () => bookmarkItems('go') },
    { label: '&Clear bookmark', fill: () => bookmarkItems('clear') }, '-', ['&Manage bookmarks...', 'bookmarks.pane']]),
};
function rbHasList(item) {
  if (rbDropDown(item.action, item.open)) return true;
  if (item.params?.length) return false;
  const v = actionDef(item.action)?.variants;
  return !!RB_LISTS[item.action] || Array.isArray(v) && v.filter(p => p.length).length > 1;
}
// A button whose list is its action's variants, none of them possible now (Copy name without a file): greyed out as the
// list would be. A list of other things (a drop-down, the bookmarks' list) is not looked at here.
function rbListAllOff(name, params) {
  if (params.length || RB_LISTS[name] || rbDropDown(name) || !rbListOnly({ action: name, params })) return false;   // a split button: its own part still works
  const variants = actionDef(name)?.variants?.filter(p => p.length) ?? [];
  return variants.length > 0 && variants.every(p => !actionAvailable(name, p));
}
const rbListOnly = item => rbDropDown(item.action, item.open) || !item.params?.length && !RB_LISTS[item.action] &&
  Array.isArray(actionDef(item.action)?.variants) && !actionDef(item.action).variants.some(p => !p.length);

async function rbListItems(item) {
  if (rbDropDown(item.action, item.open)) return rbDropDownItems([item.action, ...(item.params ?? [])]);
  if (RB_LISTS[item.action]) return RB_LISTS[item.action]();
  const def = actionDef(item.action), clip = ['pasteClip', 'copyClip', 'cutClip', 'clipboard.exchange'].includes(item.action);
  if (clip) Object.assign(clips, await host('clipState').catch(() => ({})));
  const items = def.variants.filter(p => p.length).map(p => ({ label: actionTitle(item.action, p).replace(/&/g, '&&'), action: item.action, params: p,
    key: clip ? (clips.previews[p[0]] || '(empty)') : keyText(item.action, ...p), checked: def.checked?.(p) }));
  if (item.action === 'pasteClip')
    items.push('-', { label: '&Active clipboard', fill: () => clipboardItems() }, '-', ['C&lear clipboard', 'clipboardClear'], ['&Manage clipboards...', 'clipboards.pane']);
  return items;
}

async function rbOpenList(button, item) {
  openMenuBelow(await rbListItems(item), button);
}

// Drop-down (docs/plans/executed/PLAN-ribbon-drop-down-lists.md): a button or corner with "open": "dropDown" whose action has a
// short form (its dropDown(), actions.js) opens that list under it; the list ends with the action itself (its window).
// An action that is its list (dropDownOnly: Recent, Favourites) opens it so always, and its list does not end with it.
const rbDropDown = (action, open) => (open === 'dropDown' || !!actionDef(action)?.dropDownOnly) && typeof actionDef(action)?.dropDown === 'function';
async function rbDropDownItems([action, ...params]) {
  const items = await actionDef(action).dropDown(params);
  if (actionDef(action).dropDownOnly) return items;
  return [...items, ...(items.length ? ['-'] : []), { label: actionTitle(action, params).replace(/&/g, '&&'), action, params, key: keyText(action, ...params) }];
}
// The right-click's choice for an action with a short form: what a click opens (`set`: "dropDown", or undefined: its
// window or pane).
const rbOpensItems = (action, open, set) => typeof actionDef(action)?.dropDown !== 'function' || actionDef(action).dropDownOnly ? [] : [{ label: '&Opens', sub: [
  { label: '&Window or pane', checked: open !== 'dropDown', run: () => set(undefined) },
  { label: '&Drop-down', checked: open === 'dropDown', run: () => set('dropDown') }] }];
const rbCornerAt = el => { const [t, g, side] = rbPath(el.dataset.corner); return ribbonCorner(rb.model.tabs[t]?.groups[g]?.corners?.[side]); };

// What opens a list: a split button's arrow, a button that is only a list, ">>". Pressed again while its list shows,
// the list only closes (menus.js closes it on mousedown; pointerdown comes first, so the click after it is skipped).
let rbListFrom = null, rbSkipClick = null;
const rbOpener = t => t.closest('.mm-ribbon [data-arrow], .mm-rb-more') ?? (() => {
  const corner = t.closest('.mm-ribbon [data-corner]');
  if (corner) { const c = rbCornerAt(corner); return c && rbDropDown(c.call[0], c.open) ? corner : null; }
  const b = t.closest('.mm-ribbon .mm-rb-btn[data-path]'), item = b && rbItemAt(rbPath(b.dataset.path));
  return item && rbListOnly(item) ? b : null;
})();
addEventListener('pointerdown', e => {
  const o = e.target instanceof Element ? rbOpener(e.target) : null;
  rbSkipClick = o && o === rbListFrom && menuBar.levels.length ? o : null;
}, true);

// ---------- Clicks ----------
const rbPath = s => s.split('.').map(x => /^-?\d+$/.test(x) ? +x : x);
const rbItemAt = ([t, g, i]) => rb.model.tabs[t]?.groups[g]?.items[i];

function rbShowTab(ti) {
  const tab = rb.model.tabs[ti];
  if (!tab) return;
  rb.tab = tab.name;
  if (!rb.changing && !rbPreviewer()) setSetting('ribbonTab', tab.name);   // a previewer's tab: not LexPen's
  for (const b of (rbNamesInTop() ? rb.els.top : rb.els.row).querySelectorAll('[data-tab]')) b.classList.toggle('mm-on', +b.dataset.tab === ti);
  for (const body of rb.els.bodies.querySelectorAll('[data-body]')) body.hidden = +body.dataset.body !== ti;
  rbRefresh();
  rbOverflow();
}

async function rbClick(e) {
  const el = e.target.closest('button');
  if (!el) return;
  rbTipsOff(false);   // slid down by Alt: it stays for what this click does
  const opener = rbOpener(e.target);
  if (opener && opener === rbSkipClick) { rbSkipClick = rbListFrom = null; return; }   // its list was open: now closed
  rbListFrom = opener;
  if (el.matches('[data-tab]')) {
    if (rb.skipTabClick) { rb.skipTabClick = false; return; }   // the end of a drag down from it
    // Only when wanted: a click slides that tab down; on the tab shown while down, up again.
    if (rbOnDemand() && rb.down && rbTabIndex() === +el.dataset.tab) return rbSlide(false);
    rbShowTab(+el.dataset.tab);
    return rbSlide(true);
  }
  if (el.matches('.mm-rb-collapse')) return runAction('ribbon.onDemand', [], { from: 'ribbon' });
  if (el.matches('[data-new-tab]')) return rbNewTab(el);
  if (el.matches('.mm-rb-done')) return rbChangeMode(false);
  if (el.matches('.mm-rb-more')) return openMenuBelow(rbOverflowItems(), el);
  if (rb.changing) return;   // in change mode the buttons do not run
  if (el.matches('[data-corner]')) {
    const c = rbCornerAt(el), call = c?.call;
    if (call && rbDropDown(call[0], c.open)) return openMenuBelow(await rbDropDownItems(call), el);
    if (call) runAction(call[0], call.slice(1), { from: 'ribbon' });
    rbSlide(false);
    return rbRefreshSoon();
  }
  if (el.matches('[data-path]')) {
    const item = rbItemAt(rbPath(el.dataset.path));
    if (!item || el.classList.contains('mm-off')) return;
    if (e.target.closest('[data-arrow]') || rbListOnly(item)) return rbOpenList(el, item);
    await runAction(item.action, item.params ?? [], { from: 'ribbon' });
    rbSlide(false);
    rbRefreshSoon();
  }
}

// ---------- The right-click ----------
function rbContext(e) {
  e.preventDefault();
  if (rb.changing) return rbEditMenu(e);
  const el = e.target.closest('.mm-rb-btn[data-path]');
  const item = el && rbItemAt(rbPath(el.dataset.path));
  if (item && rbHasList(item)) return rbOpenList(el, item);
  if (rbPreviewer()) return;   // its ribbon is changed in LexPen (its change mode), not here
  openContextMenu(rbMenuItems(), e.clientX, e.clientY);
}

// The ribbon's own: change it, the Customize window, Reset, and what the top bar shows.
const rbMenuItems = () => [['&Change the ribbon', 'ribbon.change'], ['C&ustomize...', 'ribbon.customize'], ['&Reset to the shipped ribbon', 'ribbon.reset'], '-',
  ['&Menu only', 'commandBar.set', 'menu'], ['&Ribbon only', 'commandBar.set', 'ribbon'], ['Menu &and ribbon', 'commandBar.set', 'both']];

// ---------- Key tips (Alt with the ribbon only; setting altOpens) ----------
const rbTipsWanted = () => rbMode() === 'ribbon' && (setting('altOpens') || 'tips') === 'tips' && !rb.changing;

function rbTipTargets() {
  if (rb.tips === 1) {
    const els = [...rb.els.top.querySelectorAll('[data-tab]')];
    return { els, tips: ribbonTips(els.map(b => b.textContent)) };
  }
  const ti = rbTabIndex(), tab = rb.model.tabs[ti], body = rb.els.bodies.querySelector(`[data-body="${ti}"]`);
  const els = [...body.querySelectorAll('.mm-rb-btn[data-path], .mm-rb-corner:not(.mm-rb-empty)')].filter(b => !b.closest('[hidden]'));
  const names = els.map(b => b.matches('[data-corner]') ? b.title.split('\n')[0] : b.querySelector('.mm-rb-label').textContent);
  const own = els.map(b => b.matches('[data-path]') ? rbItemAt(rbPath(b.dataset.path))?.tip : '');
  return { els, tips: ribbonTips(names, own), tab };
}

function rbShowTips() {
  for (const t of document.querySelectorAll('.mm-rb-tip')) t.remove();
  if (!rb.tips) return;
  rbSlide(true);   // only when wanted: down with its tips
  const { els, tips } = rbTipTargets();
  els.forEach((el, i) => el.append(Object.assign(document.createElement('span'), { className: 'mm-rb-tip', textContent: tips[i] })));
}
// slideUp false: a tip or a click on the ribbon goes on with it (only when wanted: it stays down for that).
function rbTipsOff(slideUp = true) {
  if (!rb.tips) return;
  rb.tips = 0;
  rb.typed = '';
  rbShowTips();
  if (slideUp) rbSlide(false);
}

addEventListener('keydown', e => {
  if (e.key === 'Alt') { rb.altAlone = !e.repeat && rbShown(); return; }
  rb.altAlone = false;
  if (rb.changing && rbShown()) return rbChangeKey(e);
  if (!rb.tips) {
    // Alt+letter with the ribbon only: the tab of that tip at once (tips), or the menus in the tab names' place.
    if (e.altKey && !e.ctrlKey && !e.shiftKey && /^Key[A-Z]$/.test(e.code) && rbMode() === 'ribbon' && !menuBar.levels.length) {
      if (rbTipsWanted()) {
        rb.tips = 1;
        if (rbTipKey(e.code[3])) { e.preventDefault(); e.stopImmediatePropagation(); }
        else rbTipsOff();
      } else rbShowMenus(true);
    }
    return;
  }
  e.preventDefault();
  e.stopImmediatePropagation();
  if (e.key === 'Escape') { if (rb.tips === 2) { rb.tips = 1; rb.typed = ''; rbShowTips(); } else rbTipsOff(); return; }
  const c = /^Key[A-Z]$|^Digit\d$/.test(e.code) ? e.code.at(-1) : '';
  if (!c || !rbTipKey(c)) rbTipsOff();
}, true);
addEventListener('keyup', e => {
  if (e.key !== 'Alt' || !rb.altAlone) return;
  rb.altAlone = false;
  if (rb.tips) return rbTipsOff();
  if (rbTipsWanted()) { e.preventDefault(); rb.tips = 1; rbShowTips(); }
  else if (rbMode() === 'ribbon' && !rb.changing) { rbShowMenus(true); openTopMenu(0, true); }
}, true);
addEventListener('mousedown', e => { if (rb.tips && !e.target.closest('.mm-rb-tip')) rbTipsOff(!e.target.closest('.mm-ribbon, .mm-rb-tabs-top')); }, true);
addEventListener('blur', rbTipsOff);

// A letter typed while the tips show: a tab opened (its buttons' tips then), a button run; two-letter tips wait for
// their second letter. True: it was one.
function rbTipKey(c) {
  const { els, tips } = rbTipTargets(), typed = rb.typed + c;
  const hit = tips.findIndex(t => t === typed);
  if (hit < 0) {
    if (tips.some(t => t.length === 2 && t.startsWith(typed))) { rb.typed = typed; return true; }
    return false;
  }
  rb.typed = '';
  const el = els[hit];
  if (rb.tips === 1) { rbShowTab(+el.dataset.tab); rb.tips = 2; rbShowTips(); return true; }
  rbTipsOff(false);
  el.click();
  return true;
}

// The menus in the tab names' place (altOpens menu), until they close (menus.js closeMenus).
function rbShowMenus(on) {
  if (rb.menus === on) return;
  rb.menus = on;
  document.body.classList.toggle('mm-rb-menus', on);
}

// ---------- Change mode ----------
function rbChangeMode(on) {
  if (rb.changing === on) return;
  rb.changing = on;
  rb.undo = [];
  rbTipsOff();
  if (on && rbMode() === 'menu') setSetting('commandBar', 'both');
  renderRibbon();
  if (typeof commandsPane !== 'undefined' && commandsPane) commandsPane.send(renderPalette());   // F1's rows draggable or not
  if (on && typeof showPalette === 'function') showPalette();
}

function rbChangeKey(e) {
  if (document.querySelector('dialog[open]') || menuBar.levels.length) return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); return rbChangeMode(false); }
  if (e.ctrlKey && !e.shiftKey && !e.altKey && e.code === 'KeyZ') { e.preventDefault(); e.stopImmediatePropagation(); rbUndo(); }
}

// Every change: the model before it kept for Ctrl+Z, then written to your ribbon.json and drawn again.
function rbChange(edit) {
  const before = structuredClone(rb.model);
  if (edit(rb.model) === false) return;
  rb.undo.push(before);
  rbSave();
}
function rbSave() {
  rb.user = true;
  host('ribbonSave', { ribbon: rb.model }).catch(e => toast('ribbon.json: ' + e.message, true));
  renderRibbon();
}
function rbUndo() {
  const before = rb.undo.pop();
  if (!before) return toast('Nothing to take back.', true);
  rb.model = before;
  rbSave();
}
async function rbReset() {
  const r = await host('ribbonReset').catch(() => null);
  if (!r) return;
  if (rb.changing) rb.undo.push(structuredClone(rb.model));
  rb.model = r.ribbon;
  rb.user = false;
  renderRibbon();
  toast('The shipped ribbon' + (rb.changing ? ' (Ctrl+Z takes it back).' : '.'), true);
}

// New...: first its kind, a tab of LexPen's windows or of the previewer (docs/plans/56-PLAN-preview-handler.md 3.11; two
// rows, as the shipped ones), then its name.
function rbNewTab(button) {
  const make = previewerTab => async () => {
    const name = await askName(previewerTab ? 'New preview tab' : 'New tab', '', 'Its name');
    if (!name?.trim()) return;
    rbChange(m => { m.tabs.push({ name: name.trim(), ...(previewerTab ? { previewer: true, rows: 2 } : {}), groups: [] }); });
    rbShowTab(rb.model.tabs.length - 1);
  };
  openMenuBelow([{ label: '&Editor tab (LexPen\'s windows)', run: make(false) },
    { label: '&Preview tab (the previewer: Explorer\'s preview pane)', run: make(true) }], button);
}
async function rbNewGroup(ti, item) {
  const name = await askName('New group', '', 'Its name');
  if (!name?.trim()) return false;
  rbChange(m => { m.tabs[ti].groups.push({ name: name.trim(), items: item ? [item] : [] }); });
  return true;
}

// ---------- Dragging (change mode) ----------
// What is dragged, as text: "lexpen-ribbon:" and { kind: item | divider | group | corner | tab, path }, or from F1
// "lexpen-call:" and an action's call. A button, a group or a corner dropped off the ribbon is removed.
let rbDragging = null;
function rbDragStart(e) {
  if (!rb.changing) return e.preventDefault();
  const el = e.target.closest('[data-path], [data-grip], [data-corner], [data-tab]');
  if (!el) return;
  const what = el.matches('[data-grip]') ? { kind: 'group', path: rbPath(el.dataset.grip) }
    : el.matches('[data-corner]') ? { kind: 'corner', path: rbPath(el.dataset.corner) }
    : el.matches('[data-tab]') ? { kind: 'tab', path: [+el.dataset.tab] }
    : { kind: el.matches('.mm-rb-div') ? 'divider' : 'item', path: rbPath(el.dataset.path) };
  rbDragging = { ...what, dropped: false };
  e.dataTransfer.setData('text/plain', 'lexpen-ribbon:' + JSON.stringify(what));
  e.dataTransfer.effectAllowed = 'move';
}

// Where a drop lands: { at: [t, g, i] and how: before | after | under }, a group's end, a corner, a tab, a new group.
function rbDropTarget(e) {
  const btn = e.target.closest('.mm-rb-btn[data-path], .mm-rb-div[data-path]');
  if (btn) {
    const r = btn.getBoundingClientRect(), small = btn.classList.contains('mm-rb-small');
    const how = e.clientY > r.top + r.height * (small ? 0.6 : 0.8) ? 'under' : e.clientX < r.left + r.width / 2 ? 'before' : 'after';
    return { kind: 'item', el: btn, path: rbPath(btn.dataset.path), how };
  }
  const corner = e.target.closest('[data-corner]');
  if (corner) return { kind: 'corner', el: corner, path: rbPath(corner.dataset.corner) };
  const tab = e.target.closest('[data-tab]');
  if (tab) return { kind: 'tab', el: tab, path: [+tab.dataset.tab] };
  const newGroup = e.target.closest('[data-new-group]');
  if (newGroup) return { kind: 'newGroup', el: newGroup, path: [+newGroup.dataset.newGroup] };
  const group = e.target.closest('[data-group]');
  if (group) return { kind: 'group', el: group, path: rbPath(group.dataset.group) };
  return null;
}
function rbMarkDrop(target) {
  for (const el of document.querySelectorAll('.mm-rb-drop')) el.classList.remove('mm-rb-drop', 'mm-rb-before', 'mm-rb-after', 'mm-rb-under');
  if (target?.el) target.el.classList.add('mm-rb-drop', target.how ? 'mm-rb-' + target.how : 'mm-rb-drop');
}
let rbTabTimer = 0;
function rbDragOver(e) {
  if (!rb.changing) return;
  const target = rbDropTarget(e);
  if (!target) return rbMarkDrop(null);
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  rbMarkDrop(target);
  rbOverTab(target);
}
// Over a tab name: that tab shows, so the button can go there.
function rbOverTab(target) {
  if (target?.kind === 'tab' && rbTabIndex() !== target.path[0] && !rbTabTimer)
    rbTabTimer = setTimeout(() => { rbTabTimer = 0; rbShowTab(target.path[0]); }, 400);
}

// A row of F1 docked (a frame of another site: the browser lets no drag from it drop here) comes with the pointer, as
// the Folder pane's file (app.js, startFolderDrag): the moves over F1's frame come from it (palette.js), those over the
// rest of the window are seen here. Let go on the ribbon: placed as a drop; elsewhere or Esc: nothing.
let rbCallDrag = null;
function rbCallDragStart(call) {
  rbCallDragEnd();
  if (!rb.changing) return;
  const move = e => { if (e.buttons & 1) rbCallDragAt(e.clientX, e.clientY); else rbCallDragEnd(); };
  const up = e => rbCallDragAt(e.clientX, e.clientY, true);
  const key = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); rbCallDragEnd(); } };
  // Its drag image: the action's name beside the pointer.
  const ghost = document.createElement('div');
  ghost.className = 'mm-rb-ghost';
  ghost.textContent = actionTitle(call[0], call.slice(1));
  ghost.hidden = true;
  document.body.append(ghost);
  rbCallDrag = { call, ghost, off: () => { removeEventListener('pointermove', move, true); removeEventListener('pointerup', up, true); removeEventListener('keydown', key, true); } };
  addEventListener('pointermove', move, true);
  addEventListener('pointerup', up, true);
  addEventListener('keydown', key, true);
  document.body.style.cursor = 'copy';
}
function rbCallDragEnd() {
  if (!rbCallDrag) return;
  rbCallDrag.off();
  rbCallDrag.ghost.remove();
  commandsPane?.send({ kind: 'ribbonDragDone' });   // F1 sees no release outside its frame
  rbCallDrag = null;
  document.body.style.cursor = '';
  clearTimeout(rbTabTimer);
  rbTabTimer = 0;
  rbMarkDrop(null);
}
// The pointer at x, y in this window; `drop`: let go there.
function rbCallDragAt(x, y, drop = false) {
  if (!rbCallDrag) return;
  Object.assign(rbCallDrag.ghost.style, { left: x + 12 + 'px', top: y + 14 + 'px' });
  rbCallDrag.ghost.hidden = false;
  const el = document.elementFromPoint(x, y);
  const target = rb.changing && el && [rb.els.el, rb.els.top].some(box => box.contains(el)) ? rbDropTarget({ target: el, clientX: x, clientY: y }) : null;
  if (!drop) { rbMarkDrop(target); return rbOverTab(target); }
  const call = rbCallDrag.call;
  rbCallDragEnd();
  if (target) rbPlace({ kind: 'call', call }, target);
}

function rbDragged(e) {
  const text = e.dataTransfer.getData('text/plain') || '';
  try {
    if (text.startsWith('lexpen-ribbon:')) return JSON.parse(text.slice('lexpen-ribbon:'.length));
    if (text.startsWith('lexpen-call:')) return { kind: 'call', call: JSON.parse(text.slice('lexpen-call:'.length)) };
  } catch { }
  return null;
}

// The item being moved, taken out of where it was (its place given back for an index fix), or made from a call.
function rbTake(m, what) {
  if (what.kind === 'call') {
    const [action, ...params] = what.call;
    return { item: params.length ? { action, params } : { action } };
  }
  if (what.kind === 'corner') {
    const [t, g, side] = what.path, corners = m.tabs[t].groups[g].corners, item = ribbonItemOf(corners?.[side]);
    if (!item) return null;
    delete corners[side];
    return { item };
  }
  if (what.kind === 'item' || what.kind === 'divider') {
    const [t, g, i] = what.path, items = m.tabs[t].groups[g].items, item = items[i];
    items.splice(i, 1);
    // The one under it in its column now starts it.
    if (item !== 'divider' && !item.stack && items[i] && items[i] !== 'divider' && items[i].stack) items[i] = { ...items[i], stack: false };
    return { item, from: [t, g, i] };
  }
  return null;
}

function rbDrop(e) {
  if (!rb.changing) return;
  const what = rbDragged(e), target = rbDropTarget(e);
  rbMarkDrop(null);
  if (!what || !target) return;
  e.preventDefault();
  if (rbDragging) rbDragging.dropped = true;
  rbPlace(what, target);
}

// What is dragged put where it is dropped.
function rbPlace(what, target) {
  if (target.kind === 'newGroup') {
    const taken = what.kind === 'group' || what.kind === 'tab' ? null : rbTake(structuredClone(rb.model), what);
    if (!taken) return;
    const make = async () => {
      const before = structuredClone(rb.model);
      const m = structuredClone(rb.model), t = rbTake(m, what);
      const name = await askName('New group', '', 'Its name');
      if (!name?.trim()) return;
      m.tabs[target.path[0]].groups.push({ name: name.trim(), items: [{ ...t.item, stack: false }] });
      rb.undo.push(before);
      rb.model = m;
      rbSave();
    };
    return make();
  }
  rbChange(m => {
    if (what.kind === 'tab') {   // a tab moved: before the one it is dropped on
      if (target.kind !== 'tab') return false;
      const [from] = what.path, [to] = target.path;
      if (from === to) return false;
      const [tab] = m.tabs.splice(from, 1);
      m.tabs.splice(to, 0, tab);
      return;
    }
    if (what.kind === 'group') {   // a group moved: before the group (or the button's group) it is dropped on, or to a tab
      const [ft, fg] = what.path, [g] = m.tabs[ft].groups.splice(fg, 1);
      if (target.kind === 'tab') { m.tabs[target.path[0]].groups.push(g); return; }
      const [tt, tg] = target.path;
      const at = tt === ft && tg > fg ? tg - 1 : tg;
      m.tabs[tt].groups.splice(target.kind === 'item' && target.how === 'after' ? at + 1 : at, 0, g);
      return;
    }
    // A target's path before the item is taken out of the same group: one less after it.
    let tpath = target.path;
    const taken = rbTake(m, what);
    if (!taken) return false;
    const item = taken.item;
    if (taken.from && target.kind === 'item' && taken.from[0] === tpath[0] && taken.from[1] === tpath[1] && taken.from[2] < tpath[2])
      tpath = [tpath[0], tpath[1], tpath[2] - 1];
    if (target.kind === 'corner') {
      if (item === 'divider') return false;
      const [t, g, side] = tpath, grp = m.tabs[t].groups[g];
      grp.corners = { ...(grp.corners ?? {}), [side]: ribbonCornerOf(item) };
      return;
    }
    if (target.kind === 'tab') {
      const tab = m.tabs[tpath[0]];
      if (!tab.groups.length) tab.groups.push({ name: tab.name, items: [] });
      tab.groups.at(-1).items.push(item === 'divider' ? item : { ...item, stack: false });
      return;
    }
    if (target.kind === 'group') { m.tabs[tpath[0]].groups[tpath[1]].items.push(item === 'divider' ? item : { ...item, stack: false }); return; }
    const [t, g, i] = tpath, items = m.tabs[t].groups[g].items;
    if (item === 'divider') { items.splice(target.how === 'before' ? i : i + 1, 0, item); return; }
    if (target.how === 'under') items.splice(i + 1, 0, { ...item, size: undefined, stack: true });
    else if (target.how === 'before') items.splice(i, 0, { ...item, stack: false });
    else items.splice(i + 1, 0, { ...item, stack: false });
  });
}

// Dropped outside the ribbon: removed.
function rbDragEnd(e) {
  clearTimeout(rbTabTimer);
  rbTabTimer = 0;
  rbMarkDrop(null);
  const what = rbDragging;
  rbDragging = null;
  if (!rb.changing || !what || what.dropped) return;
  const inside = [rb.els.el, rb.els.top].some(el => { const r = el.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; });
  if (inside) return;
  rbRemove(what);
}
const rbLastPreviewTab = t => !!rb.model.tabs[t]?.previewer && rb.model.tabs.filter(x => x.previewer).length === 1;
function rbRemove(what) {
  if (what.kind === 'tab' && rbLastPreviewTab(what.path[0]))
    return toast('The last preview tab stays: it is all the previewer (Explorer\'s preview pane) has. Remove its buttons instead.', true);
  rbChange(m => {
    if (what.kind === 'tab') { m.tabs.splice(what.path[0], 1); return; }
    if (what.kind === 'group') { m.tabs[what.path[0]].groups.splice(what.path[1], 1); return; }
    if (!rbTake(m, what)) return false;
  });
}

// ---------- The right-click in change mode ----------
function rbEditMenu(e) {
  const el = e.target.closest('[data-path], [data-corner], [data-grip], [data-group], [data-tab]');
  let items = [];
  if (el?.matches('.mm-rb-btn[data-path]')) {
    const path = rbPath(el.dataset.path), [t, g, i] = path, item = rbItemAt(path), def = actionDef(item.action);
    const set = (fn) => () => rbChange(m => { const it = m.tabs[t].groups[g].items[i]; if (it === 'divider') return false; fn(it, m.tabs[t].groups[g].items); });
    const variants = def?.variants?.filter(p => p.length) ?? [];
    items = [
      { label: '&Large', checked: item.size === 'large', run: set(it => { it.size = 'large'; delete it.stack; }) },
      { label: '&Small', checked: item.size !== 'large', run: set(it => { delete it.size; }) },
      { label: 'S&tacked under the one above', checked: !!item.stack, run: set(it => { it.stack = !it.stack; }) },
      ...(variants.length ? [{ label: '&Parameter', sub: [
        { label: '&None (the action itself, its list)', checked: !item.params?.length, run: set(it => { delete it.params; }) },
        ...variants.map(p => ({ label: actionTitle(item.action, p).replace(/&/g, '&&'), checked: JSON.stringify(item.params ?? []) === JSON.stringify(p), run: set(it => { it.params = p; }) }))] }] : []),
      { label: 'Rena&me...', run: async () => { const v = await askName('Label (empty: the action\'s title)', item.label ?? '', actionTitle(item.action, item.params ?? []), undefined, true); if (v !== null) set(it => { if (v.trim()) it.label = v.trim(); else delete it.label; })(); } },
      { label: '&Key tip...', run: async () => {
        const v = await askName('Key tip (one or two letters; empty: from the label)', item.tip ?? '', 'A letter');
        if (v === null) return;
        const tip = v.trim().slice(0, 2).toUpperCase();
        // No tip on this tab may start another ("P" and "PF": the P would run before the F is typed).
        const clash = rb.model.tabs[t].groups.flatMap(gr => gr.items).find(it => it !== item && it.tip && tip && (it.tip.startsWith(tip) || tip.startsWith(it.tip)));
        if (clash) return toast(`Key tip ${tip} clashes with ${clash.tip} (${rbName(clash)}): one may not start the other.`, true);
        set(it => { if (tip) it.tip = tip; else delete it.tip; })();
      } },
      { label: '&Divider before it', checked: g >= 0 && rb.model.tabs[t].groups[g].items[i - 1] === 'divider',
        run: () => rbChange(m => { const its = m.tabs[t].groups[g].items; if (its[i - 1] === 'divider') its.splice(i - 1, 1); else its.splice(i, 0, 'divider'); }) },
      '-',
      ...rbOpensItems(item.action, item.open, open => set(it => { if (open) it.open = open; else delete it.open; })()),
      { label: 'Into the l&eft corner', run: () => rbChange(m => { const grp = m.tabs[t].groups[g], [it] = grp.items.splice(i, 1); grp.corners = { ...(grp.corners ?? {}), left: ribbonCornerOf(it) }; }) },
      { label: 'Into the r&ight corner', run: () => rbChange(m => { const grp = m.tabs[t].groups[g], [it] = grp.items.splice(i, 1); grp.corners = { ...(grp.corners ?? {}), right: ribbonCornerOf(it) }; }) },
      '-', { label: '&Remove', run: () => rbRemove({ kind: 'item', path }) }];
  } else if (el?.matches('.mm-rb-div[data-path]')) {
    items = [{ label: '&Remove the divider', run: () => rbRemove({ kind: 'divider', path: rbPath(el.dataset.path) }) }];
  } else if (el?.matches('[data-corner]')) {
    const path = rbPath(el.dataset.corner), [t, g, side] = path, c = ribbonCorner(rb.model.tabs[t].groups[g].corners?.[side]), has = !!c;
    items = [...(c ? rbOpensItems(c.call[0], c.open, open => rbChange(m => {
      const grp = m.tabs[t].groups[g], it = ribbonItemOf(grp.corners[side]);
      if (open) it.open = open; else delete it.open;
      grp.corners[side] = ribbonCornerOf(it);
    })) : []),
      { label: 'Make it a &button', enabled: has, run: () => rbChange(m => { const taken = rbTake(m, { kind: 'corner', path }); if (!taken) return false; m.tabs[t].groups[g].items.push(taken.item); }) },
      { label: '&Remove from the corner', enabled: has, run: () => rbRemove({ kind: 'corner', path }) }];
  } else if (el?.matches('[data-grip], [data-group]')) {
    const [t, g] = rbPath(el.dataset.grip ?? el.dataset.group), grp = rb.model.tabs[t].groups[g];
    items = [{ label: '&Rename the group...', run: async () => { const v = await askName('Group name', grp.name, 'Its name'); if (v?.trim()) rbChange(m => { m.tabs[t].groups[g].name = v.trim(); }); } },
      { label: '&Remove the group', run: () => rbRemove({ kind: 'group', path: [t, g] }) }];
  } else if (el?.matches('[data-tab]')) {
    const t = +el.dataset.tab, tab = rb.model.tabs[t];
    items = [{ label: '&Rename the tab...', run: async () => { const v = await askName('Tab name', tab.name, 'Its name'); if (v?.trim()) rbChange(m => { if (rb.tab === m.tabs[t].name) rb.tab = v.trim(); m.tabs[t].name = v.trim(); }); } },
      { label: 'Move &left', enabled: t > 0, run: () => rbChange(m => { m.tabs.splice(t - 1, 0, ...m.tabs.splice(t, 1)); }) },
      { label: 'Move ri&ght', enabled: t < rb.model.tabs.length - 1, run: () => rbChange(m => { m.tabs.splice(t + 1, 0, ...m.tabs.splice(t, 1)); }) },
      { label: 'R&emove the tab', enabled: !rbLastPreviewTab(t), run: () => rbRemove({ kind: 'tab', path: [t] }) }];
  }
  // A preview tab (the previewer's): its height, wherever its right-click is while it shows.
  const shown = rb.model.tabs[rbTabIndex()];
  if (shown?.previewer) items.push(...(items.length ? ['-'] : []), { label: `Height of the preview tab "${shown.name.replace(/&/g, '&&')}"`, sub: [1, 2, 3].map(n => ({
    label: `&${n} row${n === 1 ? '' : 's'}${n < 3 ? ' (small buttons)' : ''}`, checked: ribbonRows(shown) === n,
    run: () => rbChange(m => { m.tabs[rbTabIndex()].rows = n; }) })) });
  items.push(...(items.length ? ['-'] : []), ['C&ustomize...', 'ribbon.customize'], ['Reset to the &shipped ribbon', 'ribbon.reset'], { label: '&Done', run: () => rbChangeMode(false) });
  openContextMenu(items, e.clientX, e.clientY);
}

// ---------- Actions ----------
appAction('ribbon.toggle', { title: 'Ribbon', hint: 'The ribbon under the menus, or the menus alone (Settings: the ribbon only, its tab names in the menus\' place)', group: 'view',
  checked: () => rbMode() !== 'menu', run: () => setSetting('commandBar', rbMode() === 'menu' ? 'both' : 'menu') });
appAction('commandBar.set', { title: 'Menu and ribbon', hint: 'What the top bar shows: the menus, the ribbon (its tab names in the menus\' place), or both', group: 'view',
  variants: [['menu'], ['ribbon'], ['both']], variantTitles: { menu: 'Menu only', ribbon: 'Ribbon only', both: 'Menu and ribbon' },
  checked: ([v]) => rbMode() === v, run: ([v]) => setSetting('commandBar', v) });
appAction('ribbon.change', { title: 'Change the ribbon', hint: 'Its change mode: drag actions from F1 onto it, buttons, groups and tabs around and off it; right-click a button for its size, label and more; Esc or Done ends it',
  group: 'view', checked: () => rb.changing, run: () => rbChangeMode(!rb.changing) });
appAction('ribbon.reset', { title: 'Reset the ribbon', hint: 'Back to the ribbon LexPen ships (your ribbon.json removed)', group: 'view', run: () => rbReset() });
appAction('ribbon.onDemand', { title: 'Ribbon only when wanted', hint: 'Only its tab names stay; Alt (the ribbon only), a drag down from the tab names or a click on one slides it down over the document, and it goes away after a button',
  group: 'view', checked: () => setting('ribbonShow') === 'onDemand', enabled: () => rbMode() !== 'menu',
  run: () => setSetting('ribbonShow', setting('ribbonShow') === 'onDemand' ? 'always' : 'onDemand') });

// ---------- The Customize window (the ribbon's right-click > Customize...) ----------
// The same changes by list and by keyboard: at the left every command (F1's, with its search), at the right the
// ribbon's tabs, groups, buttons, dividers and corners in order. Enter in the left list adds the command after the
// line chosen at the right (into its group); Del removes the line chosen; Alt+Up / Alt+Down move it.
function rbCustomize() {
  let dlg = document.querySelector('.mm-rb-customize');
  if (!dlg) {
    dlg = Object.assign(document.createElement('dialog'), { className: 'mm-rb-customize' });
    dlg.innerHTML = `<div class="mm-rbc-head">Customize the ribbon</div>
      <div class="mm-rbc-lists">
        <div class="mm-rbc-side"><input class="mm-rbc-search" type="text" spellcheck="false" placeholder="Search a command">
          <select class="mm-rbc-actions" size="20"></select></div>
        <div class="mm-rbc-mid"><button data-rbc="add" title="After the line chosen at the right (Enter in the left list)">Add &gt;</button></div>
        <div class="mm-rbc-side"><select class="mm-rbc-ribbon" size="21"></select></div>
        <div class="mm-rbc-buttons">
          <button data-rbc="up" title="Alt+Up">Up</button><button data-rbc="down" title="Alt+Down">Down</button>
          <button data-rbc="remove" title="Del">Remove</button><hr>
          <button data-rbc="size">Large / small</button><button data-rbc="stack">Stacked</button>
          <button data-rbc="dropDown" title="A button or corner whose action has a list (Manage clipboards..., Manage bookmarks..., ...): that list under it, or its window">Drop-down</button>
          <button data-rbc="divider">Divider</button><button data-rbc="rename" title="A tab, a group, or a button (its label)">Rename...</button><hr>
          <button data-rbc="newTab">New tab...</button><button data-rbc="newGroup">New group...</button><hr>
          <button data-rbc="reset">Reset</button><button data-rbc="close">Close</button></div>
      </div>`;
    document.body.append(dlg);
    const $q = s => dlg.querySelector(s), search = $q('.mm-rbc-search'), actions = $q('.mm-rbc-actions'), list = $q('.mm-rbc-ribbon');
    search.addEventListener('input', () => rbcFillActions(dlg));
    actions.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); rbcDo(dlg, 'add'); } });
    actions.addEventListener('dblclick', () => rbcDo(dlg, 'add'));
    list.addEventListener('keydown', e => {
      if (e.key === 'Delete') { e.preventDefault(); rbcDo(dlg, 'remove'); }
      else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); rbcDo(dlg, e.key === 'ArrowUp' ? 'up' : 'down'); }
    });
    dlg.addEventListener('click', e => { const b = e.target.closest('[data-rbc]'); if (b) rbcDo(dlg, b.dataset.rbc); });
    dlg.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); dlg.close(); } }, true);
    list.addEventListener('change', () => rbcShow(dlg));
    dlg.addEventListener('close', () => rbcShow(dlg));   // the outline gone
  }
  rbcFillActions(dlg);
  if (rbMode() === 'menu') setSetting('commandBar', 'both');   // as change mode: a ribbon to see the changes on
  rb.customizing = true;   // only when wanted: shown always while it is open
  rbApplyShow();
  dlg.addEventListener('close', () => { rb.customizing = false; rbApplyShow(); }, { once: true });
  dlg.style.margin = `${Math.round(document.querySelector('.mm-ribbon')?.getBoundingClientRect().bottom ?? 0) + 8}px auto auto`;   // under the ribbon
  dlg.showModal();
  rbcFillRibbon(dlg, 0);
  dlg.querySelector('.mm-rbc-search').focus();
}

function rbcFillActions(dlg) {
  const q = dlg.querySelector('.mm-rbc-search').value.trim().toLowerCase(), sel = dlg.querySelector('.mm-rbc-actions');
  const entries = paletteEntries().filter(e => !q || (e.title + ' ' + e.name).toLowerCase().includes(q));
  sel.innerHTML = ACTION_GROUPS.map(([group, label]) => {
    const list = entries.filter(e => e.group === group);
    return list.length ? `<optgroup label="${escapeHtml(label)}">` + list.map(e => `<option value="${escapeHtml(JSON.stringify([e.name, ...e.params]))}">${escapeHtml(e.title)}</option>`).join('') + '</optgroup>' : '';
  }).join('');
  sel.selectedIndex = 0;
}

// The lines at the right: { path, kind (tab | group | item | divider | corner), text }.
function rbcLines() {
  const lines = [];
  rb.model.tabs.forEach((t, ti) => {
    lines.push({ kind: 'tab', path: [ti], text: `${t.name}` });
    t.groups.forEach((g, gi) => {
      lines.push({ kind: 'group', path: [ti, gi], text: `   ${g.name}` });
      for (const side of ['left', 'right']) if (g.corners?.[side]) {
        const k = ribbonCorner(g.corners[side]), c = k.call;
        lines.push({ kind: 'corner', path: [ti, gi, side], text: `      corner ${side}: ${actionTitle(c[0], c.slice(1))}${rbDropDown(c[0], k.open) ? ' (drop-down)' : ''}` });
      }
      g.items.forEach((it, i) => lines.push(it === 'divider'
        ? { kind: 'divider', path: [ti, gi, i], text: '      ----' }
        : { kind: 'item', path: [ti, gi, i], text: `      ${it.stack ? '  + ' : ''}${rbName(it)}${it.size === 'large' ? ' (large)' : ''}${rbDropDown(it.action, it.open) ? ' (drop-down)' : ''}` }));
    });
  });
  return lines;
}
function rbcFillRibbon(dlg, select) {
  const sel = dlg.querySelector('.mm-rbc-ribbon'), lines = rbcLines();
  sel.innerHTML = lines.map((l, n) => `<option value="${n}" class="mm-rbc-${l.kind}">${escapeHtml(l.text)}</option>`).join('');
  sel.selectedIndex = Math.max(0, Math.min(select ?? sel.selectedIndex, lines.length - 1));
  dlg.rbcLines = lines;
  rbcShow(dlg);
}

// The line chosen at the right shown on the ribbon: its tab opened, the tab, group, corner or button outlined.
function rbcShow(dlg) {
  for (const x of document.querySelectorAll('.mm-rb-picked')) x.classList.remove('mm-rb-picked');
  const line = dlg.rbcLines?.[dlg.querySelector('.mm-rbc-ribbon').selectedIndex];
  if (!line || !dlg.open) return;
  rbShowTab(line.path[0]);
  const p = line.path.join('.'), attr = { tab: 'data-tab', group: 'data-group', corner: 'data-corner' }[line.kind] ?? 'data-path';
  for (const x of document.querySelectorAll(`.mm-ribbon [${attr}="${p}"], .mm-rb-tabs-top [${attr}="${p}"]`)) x.classList.add('mm-rb-picked');
}
const rbcSame = (a, b) => JSON.stringify(a) === JSON.stringify(b);

async function rbcDo(dlg, what) {
  const sel = dlg.querySelector('.mm-rbc-ribbon'), line = dlg.rbcLines?.[sel.selectedIndex];
  const pick = path => { const n = rbcLines().findIndex(l => rbcSame(l.path, path)); rbcFillRibbon(dlg, n < 0 ? sel.selectedIndex : n); };
  if (what === 'close') return dlg.close();
  if (what === 'reset') { await rbReset(); return rbcFillRibbon(dlg, 0); }
  if (what === 'newTab') {
    const name = await askName('New tab', '', 'Its name');
    if (name?.trim()) { rbChange(m => { m.tabs.push({ name: name.trim(), groups: [] }); }); pick([rb.model.tabs.length - 1]); }
    return;
  }
  if (!line) return;
  const [t, g, i] = line.path;
  if (what === 'add') {
    const v = dlg.querySelector('.mm-rbc-actions').value;
    if (!v) return;
    const [action, ...params] = JSON.parse(v), item = params.length ? { action, params } : { action };
    let to = null;
    rbChange(m => {
      const tab = m.tabs[t];
      if (line.kind === 'tab') { if (!tab.groups.length) tab.groups.push({ name: tab.name, items: [] }); to = [t, tab.groups.length - 1, tab.groups.at(-1).items.push(item) - 1]; return; }
      const items = tab.groups[g].items;
      if (line.kind === 'group' || line.kind === 'corner') { to = [t, g, items.push(item) - 1]; return; }
      items.splice(i + 1, 0, item);
      to = [t, g, i + 1];
    });
    return pick(to);
  }
  if (what === 'newGroup') {
    const name = await askName('New group', '', 'Its name');
    if (name?.trim()) { rbChange(m => { m.tabs[t].groups.splice(g === undefined ? m.tabs[t].groups.length : g + 1, 0, { name: name.trim(), items: [] }); }); pick([t, g === undefined ? rb.model.tabs[t].groups.length - 1 : g + 1]); }
    return;
  }
  if (what === 'rename' && (line.kind === 'tab' || line.kind === 'group')) {
    const old = line.kind === 'tab' ? rb.model.tabs[t].name : rb.model.tabs[t].groups[g].name;
    const name = await askName(line.kind === 'tab' ? 'Tab name' : 'Group name', old, 'Its name');
    if (name?.trim()) rbChange(m => { if (line.kind === 'tab') { if (rb.tab === old) rb.tab = name.trim(); m.tabs[t].name = name.trim(); } else m.tabs[t].groups[g].name = name.trim(); });
    return pick(line.path);
  }
  if (what === 'remove') {
    rbRemove({ kind: line.kind, path: line.path });
    return rbcFillRibbon(dlg, sel.selectedIndex);
  }
  if (what === 'up' || what === 'down') {
    const d = what === 'up' ? -1 : 1;
    let to = line.path;
    rbChange(m => {
      const list = line.kind === 'tab' ? m.tabs : line.kind === 'group' ? m.tabs[t].groups : line.kind === 'corner' ? null : m.tabs[t].groups[g].items;
      if (!list) return false;
      const at = line.path.at(-1), next = at + d;
      if (next < 0 || next >= list.length) return false;
      [list[at], list[next]] = [list[next], list[at]];
      to = [...line.path.slice(0, -1), next];
    });
    return pick(to);
  }
  if (what === 'dropDown') {   // a button or a corner: its action's list under it, or its window (plan 46)
    rbChange(m => {
      const grp = m.tabs[t].groups[g], it = line.kind === 'corner' ? ribbonItemOf(grp.corners?.[i]) : line.kind === 'item' ? grp.items[i] : null;
      if (!it || it === 'divider' || typeof actionDef(it.action)?.dropDown !== 'function' || actionDef(it.action).dropDownOnly) return false;
      if (it.open) delete it.open; else it.open = 'dropDown';
      if (line.kind === 'corner') grp.corners[i] = ribbonCornerOf(it);
    });
    return pick(line.path);
  }
  if (line.kind !== 'item' && what !== 'divider') return;
  if (what === 'divider') { rbChange(m => { const its = m.tabs[t].groups[g]?.items; if (!its) return false; its.splice((i ?? its.length - 1) + 1, 0, 'divider'); }); return pick([t, g, (i ?? 0) + 1]); }
  if (what === 'size') rbChange(m => { const it = m.tabs[t].groups[g].items[i]; if (it.size === 'large') delete it.size; else { it.size = 'large'; delete it.stack; } });
  if (what === 'stack') rbChange(m => { const it = m.tabs[t].groups[g].items[i]; it.stack = !it.stack; });
  if (what === 'rename') {   // a button's name is its label (a long macro name made short)
    const it = rb.model.tabs[t].groups[g].items[i];
    const v = await askName('Label (empty: the action\'s title)', it.label ?? '', actionTitle(it.action, it.params ?? []), undefined, true);
    if (v !== null) rbChange(m => { const x = m.tabs[t].groups[g].items[i]; if (v.trim()) x.label = v.trim(); else delete x.label; });
  }
  pick(line.path);
}
appAction('ribbon.customize', { title: 'Customize the ribbon...', hint: 'The ribbon\'s tabs, groups and buttons as a list beside every command: add, remove, move, large or small, labels (also by keyboard)', group: 'view',
  run: () => { if (!rb.model) return; rbCustomize(); } });