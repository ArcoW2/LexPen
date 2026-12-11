'use strict';
// Actions: what a key (keys.json), a menu item, a formatting bar button or F1 runs.
// App actions work the same in every file; they are defined here. Language actions (format, comments,
// sections) belong to the language of the file: languages\<name>\language.json, its `actions` part, with
// the action kinds command and jump (PLAN-language-packs.md adds linePrefix, wrap, insert). Loaded before app.js;
// the functions the actions call are in app.js and format.js.

const PASS = Symbol('pass');   // returned by an action that does not apply here: the key keeps its own meaning

// F1 shows the actions in these groups, in this order.
// F1's groups are the menus (docs/plans/executed/PLAN-menu-structure.md 3.6), then the setting toggles.
const ACTION_GROUPS = [['file', 'File'], ['edit', 'Edit'], ['select', 'Select'], ['find', 'Find'], ['go', 'Go'], ['format', 'Format'],
  ['view', 'View'], ['window', 'Window'], ['tools', 'Tools'], ['options', 'Options'], ['settings', 'Settings']];
// An action's F1 group: the menu it is in (the first, its submenus included; not the ones filled when they open), else
// by its own group.
const GROUP_MENU = { files: 'file', tabs: 'window', view: 'view', edit: 'edit', clipboard: 'edit', bookmarks: 'go', highlights: 'edit',
  macros: 'tools', format: 'format', settings: 'settings' };
let menuHomes = null;
function actionGroup(name, def) {
  if (!menuHomes) {
    menuHomes = new Map();
    const walk = (items, group) => {
      for (const it of items) {
        const action = Array.isArray(it) ? it[1] : it?.action;
        if (action && !menuHomes.has(action)) menuHomes.set(action, group);
        if (Array.isArray(it?.sub)) walk(it.sub, group);   // a list ('-', a separator, is a string: its .sub is String's)
      }
    };
    for (const [title, items] of MENUS) if (Array.isArray(items)) walk(items, title.replace('&', '').toLowerCase());
  }
  return menuHomes.get(name) ?? GROUP_MENU[def.group] ?? 'format';
}

// ---------- App actions ----------
// { title, hint, group, run(params, ctx), editor: works on the editor, move: Shift selects,
//   variants: the parameter lists F1 offers: [[1], [2]], variantTitles: { "1": "..." },
//   checked(params): a tick in the menu, enabled(params): greyed out when false,
//   auto(params): on by itself, not chosen (the ribbon: a dotted line instead of lit; Hex for a binary file),
//   dropDown(params): its short form, the items of a list of what its window shows (a ribbon button or corner with
//   "open": "dropDown" opens it under itself; ribbon.js, docs/plans/executed/PLAN-ribbon-drop-down-lists.md),
//   dropDownOnly: the action is that list (Recent, Favourites): on the ribbon always a drop-down }
const appActions = new Map();
const appAction = (name, def) => appActions.set(name, { name, ...def });

// ---------- Language packs ----------
// The packs, the language of a document and its actions: languages.js. Plain text is the base: an action a
// language does not have itself is taken from plain text.

const isAction = name => appActions.has(name) || packActionNames().includes(name);
const isMove = name => !!appActions.get(name)?.move || !!langDef(activeDoc(), name)?.jump;

// The definition of an action for the active file: { title, hint, group, ... } or null.
function actionDef(name) {
  const app = appActions.get(name);
  if (app) return app;
  for (const pack of [packs[languageOf(activeDoc())], ...PACK_NAMES.map(n => packs[n])]) {
    const def = pack?.actions?.[name];
    if (def) return { name, group: 'format', ...def };
  }
  return null;
}

function actionTitle(name, params = []) {
  const def = actionDef(name);
  if (!def) return name;
  return def.variantTitles?.[params.join(' ')] ?? (params.length ? `${def.title} ${params.join(' ')}` : def.title);
}

// Can the action run on the active file? Language actions need the language to have them (and comments
// need comment markers); editor actions need an editor.
function actionAvailable(name, params = []) {
  const app = appActions.get(name);
  if (app) return app.enabled ? !!app.enabled(params) : app.preview ? !!previewOrEditor() : !app.editor || !!editorPane();
  const doc = activeDoc(), def = langDef(doc, name);
  if (!def || !editorPane()) return false;
  if (COMMENT_COMMANDS.includes(def.command)) return !!commentMarkers(doc)[def.command === 'toggleComment' ? 'any' : 'block'];
  return true;
}

// The pane whose editor an action works on. From a key: the editor that has the focus. From a menu, the
// format bar or F1: the active pane's editor, which then gets the focus back.
function editorPane(ctx = {}) {
  if (ctx.from === 'key') return panes.find(p => p.cm?.hasFocus() && p.active && !p.active.hex && p.el.dataset.mode !== 'preview') ?? null;
  const pane = panes[state.activePane];
  if (!pane.cm || !pane.active || pane.active.hex || pane.el.dataset.mode === 'preview') return null;   // Hex: no editor (hexview.js)
  if (ctx.from) pane.cm.focus();
  return pane;
}

// Where an action that works in the preview too (the bookmarks, plan 31) works: { pane, preview }. From a key: the
// editor that has the focus, else the preview that has it (at the preview's cursor). From a menu, the format bar or
// F1: the active pane, the part of its tab that had the focus last (preview only: the preview).
function previewOrEditor(ctx = {}) {
  if (ctx.from === 'key') {
    const editor = editorPane(ctx);
    if (editor) return { pane: editor, preview: false };
    const pane = panes.find(p => p.active && p.active.mode !== 'edit' && !p.el.hidden && p.previewEl.contains(document.activeElement));
    return pane ? { pane, preview: true } : null;
  }
  const pane = panes[state.activePane], tab = pane.active;
  if (!tab || tab.hex) return null;   // Hex: neither (hexview.js)
  if (tab.mode === 'preview' || (tab.mode === 'split' && tab.focusPart === 'preview')) {
    if (ctx.from) pane.previewEl.focus({ preventScroll: true });
    return { pane, preview: true };
  }
  const editor = editorPane(ctx);
  return editor ? { pane: editor, preview: false } : null;
}

// A key typed in a text field outside the editor (find, replace, the search, ...): an editor action leaves it to
// the field, so Ctrl+V pastes there, Ctrl+C copies from it, Ctrl+Z undoes in it.
const inTextField = ctx => ctx.from === 'key' && !!document.activeElement?.matches('input, textarea, [contenteditable]:not([contenteditable=false])')
  && !document.activeElement.closest('.CodeMirror');

let lastAction = null;   // the last action run, for the stall log (app.js)
let lastActionAt = 0;    // when: a pane shown right after it flashes (docks.js, flashDockSoon)

function runAction(name, params = [], ctx = {}) {
  lastAction = name;
  lastActionAt = Date.now();
  if (typeof recordAction === 'function') recordAction(name, params, ctx);   // a macro being recorded (macros.js)
  const app = appActions.get(name);
  if (app) {
    if (app.preview) {
      const at = previewOrEditor(ctx);
      if (at) return app.run(params, { ...ctx, ...at });
      return inTextField(ctx) ? PASS : undefined;
    }
    if (app.editor) {
      const pane = editorPane(ctx);
      if (pane) return app.run(params, { ...ctx, pane });
      if (!inTextField(ctx)) return;
      return app.field ? app.field(document.activeElement) : PASS;
    }
    return app.run(params, ctx);
  }
  // ctx.language: an action of that language (the inner language's bar), else of the document's.
  const pane = editorPane(ctx), def = pane && (ctx.language && packs[ctx.language]
    ? packs[ctx.language].actions?.[name] ?? packs.plaintext?.actions?.[name] : langDef(pane.active.doc, name));
  if (!def) return inTextField(ctx) ? PASS : undefined;   // no editor, or not in this language: nothing happens
  return runLanguage(pane, def, params, ctx);
}

function runLanguage(pane, def, params, ctx) {
  const cm = pane.cm;
  if (def.jump) return jumpTo(cm, def.jump, params[0] ?? 1, ctx.extend);
  if (cm.getOption('readOnly')) return toast('This tab is read-only.');
  if (def.command) return EDIT_COMMANDS[def.command]?.(cm, ...params);
  if (def.insert != null) return insertSnippet(cm, def.insert);
  if (Array.isArray(def.wrap)) return wrapSelection(cm, ...def.wrap);
  if (def.linePrefix != null) return toggleLinePrefix(cm, String(def.linePrefix));
  if (def.convert) return runConvert(pane, String(def.convert));   // convert.js
  if (def.format) return runFormat(pane, String(def.format), ctx.language);
}

// ---------- The app actions ----------
appAction('newFile', { title: 'New file', hint: 'A draft until it is saved', group: 'files', run: () => newFile() });
appAction('openFile', { title: 'Open file...', hint: 'One or more files, in tabs', group: 'files', run: () => commands.openFile() });
appAction('openFolder', { title: 'Open folder...', hint: 'In the folder pane', group: 'files', run: () => commands.openFolder() });
appAction('save', { title: 'Save', hint: 'The file of the active tab', group: 'files', run: () => commands.save() });
appAction('saveAs', { title: 'Save as...', hint: 'Under another name; an ANSI file becomes UTF-8', group: 'files', run: () => commands.saveAs() });
// Print (docs/plans/executed/PLAN-printing.md): the Print window on the active document, its selected lines when there are;
// printsource.js, loaded on the first print.
appAction('print', { title: 'Print...', hint: 'The document on paper or as a PDF: a preview of its pages, with its highlights and notes or without, the settings kept as stored ones', group: 'files',
  enabled: () => !!activeDoc(), run: async () => { await loadScript('printsource.js'); await printDoc(activeDoc(), panes[state.activePane]); } });
appAction('revertToSaved', { title: 'Revert to saved', hint: 'The file as it is on disk; Ctrl+Z gives your changes back', group: 'files',
  enabled: () => canRevert(activeDoc()), run: () => revertDoc(activeDoc()) });
appAction('file.rename', { title: 'Rename...', hint: "Rename this tab's file on disk; its tabs follow, also in other windows (in the folder pane: F2 on a file or folder)", group: 'files',
  enabled: () => !!activeDoc()?.path && macroNameOf(activeDoc().path) === null, run: () => renameFile(activeDoc().path) });   // a macro: Give name in Macros
// Copy name to Windows clipboard (plan 37, app.js pathPart): a part of the active document's path, or of the path given
// (the folder pane's and a tab's menus).
appAction('file.copy', { title: 'Copy name to Windows clipboard', hint: "A part of the file's name: Filename, Filename.ext, Path, Path and filename.ext, or the last two relative to the folder pane's root", group: 'files',
  variants: [['name'], ['nameExt'], ['dir'], ['full'], ['relDir'], ['relFull']],
  variantTitles: { name: 'Copy name: Filename', nameExt: 'Copy name: Filename.ext', dir: 'Copy name: Path', full: 'Copy name: Path and filename.ext',
    relDir: 'Copy name: Relative path', relFull: 'Copy name: Relative path and filename.ext' },
  enabled: ([, path]) => !!(path ?? activeDoc()?.path), run: ([part, path]) => copyName(part, path ?? activeDoc()?.path) });
appAction('draft.rename', { title: 'Rename draft...', hint: 'A name for this draft (a new document not saved as a file yet), shown in its tab and offered by Save as; with an extension a language knows (.sql): that language', group: 'files',
  enabled: () => !!activeDoc()?.draft, run: () => renameDraft(activeDoc()) });
appAction('closeTab', { title: 'Close tab', hint: 'Asks about unsaved changes', group: 'files', run: () => commands.closeTab() });
appAction('reopenTab', { title: 'Reopen closed tab', hint: 'The last tab closed in this window', group: 'files', run: () => reopenTab() });
appAction('closeAllTabs', { title: 'Close all tabs', hint: 'Of the active pane; pinned tabs stay', group: 'files',
  run: () => closeTabs([...panes[state.activePane].tabs]) });
// An on/off action as three (plan 23): name.toggle (the menus' one, with its check mark) switches it; name.on and
// name.off (or .show / .hide; words) set it, and do nothing when it already is so. get: on or not; flip: switch it.
function toggleAction(name, def, get, flip, words = ['on', 'off']) {
  appAction(name + '.toggle', { ...def, checked: get, run: flip });
  for (const [word, on] of [[words[0], true], [words[1], false]])
    appAction(`${name}.${word}`, { ...def, title: `${def.title}: ${word}`, hint: `${def.hint} (${word}; nothing when it already is)`,
      checked: (params, ctx) => !!get(params, ctx) === on,   // pressed while it is so (the ribbon's Day and Night)
      run: (params, ctx) => { if (!!get(params, ctx) !== on) flip(params, ctx); } });
}

toggleAction('pin', { title: 'Pin tab', hint: 'Closing it asks first; closing several tabs leaves it open', group: 'tabs',
  enabled: () => !!activeTab() }, () => !!activeTab()?.pinned, () => activeTab() && togglePin(activeTab()));
toggleAction('readOnly', { title: 'Read-only', hint: 'This tab cannot change the file', group: 'tabs', enabled: () => !!activeTab() },
  () => !!activeTab() && readOnlyShown(activeTab()), () => activeTab() && setReadOnly(activeTab(), !readOnlyShown(activeTab())));
appAction('projects', { title: 'Projects...', hint: 'Every project and its windows: open one, a new project, rename, move this window', group: 'files',
  run: () => openProjectMenu() });
appAction('fileTypes', { title: 'File types...', hint: 'Which file types a double-click in Explorer opens in LexPen (Settings > App > Windows Explorer)', group: 'files',
  run: () => host('openFileTypes') });
appAction('themeColours', { title: 'Theme colours...', hint: 'Every colour of a theme: what it is for, where it comes from, its value, and an example', group: 'settings',
  run: () => host('openThemeColours') });
appAction('newProject', { title: 'New project...', hint: 'A new empty window in a new project', group: 'files',
  run: async () => { const name = await askName('New project', ''); if (name !== null) host('project', { kind: 'new', name }); } });
appAction('renameProject', { title: 'Rename this project...', hint: 'The name of this window\'s project', group: 'files', run: () => renameProject() });
appAction('moveWindowToProject', { title: 'Move this window to a project...', hint: 'Another project, or a new one', group: 'files',
  run: () => openProjectMenu('move') });
appAction('closeWindow', { title: 'Close window', hint: 'Asks about unsaved changes', group: 'files', run: () => host('exit') });

appAction('nextDocument', { title: 'Next document', hint: 'Through the tabs of the window', group: 'tabs', run: () => nextDocument(1) });
appAction('previousDocument', { title: 'Previous document', hint: 'Through the tabs of the window', group: 'tabs', run: () => nextDocument(-1) });
appAction('stepTab', { title: 'Tab', hint: 'The next / previous tab in tab bar order, on to the other pane after the last one (before the first one)', group: 'tabs',
  variants: [[1], [-1]], variantTitles: { 1: 'Next tab, on to the other pane', '-1': 'Previous tab, on to the other pane' }, run: ([dir = 1]) => stepTab(+dir) });
appAction('previousActive', { title: 'Previously active document', hint: 'The document active before this one; again: back', group: 'tabs', run: () => previousActive() });
// While comparing, the key with a selection or with the cursor in a difference copies it across instead (compare.js).
appAction('nextTab', { title: 'Next tab', hint: 'The tab to the right in this pane, in tab bar order; comparing, with a selection or the cursor in a difference: the left side\'s lines over the right side\'s', group: 'tabs',
  run: (_, ctx) => (ctx.from === 'key' && comparing() && compareCopy(1)) || cycleTab(1) });
appAction('previousTab', { title: 'Previous tab', hint: 'The tab to the left in this pane, in tab bar order; comparing, with a selection or the cursor in a difference: the right side\'s lines over the left side\'s', group: 'tabs',
  run: (_, ctx) => (ctx.from === 'key' && comparing() && compareCopy(-1)) || cycleTab(-1) });

// ---------- The compare (compare.js) ----------
const comparing = () => typeof cmp !== 'undefined' && cmp.on;   // compare.js loads after this file
appAction('compareFiles', { title: 'Compare files...', hint: 'Two files side by side, the differences marked: pick the left one, then the right one', group: 'files',
  run: async () => {
    const [a] = await host('pickFile', { one: true }) ?? [];
    if (!a) return;
    const [b] = await host('pickFile', { one: true, at: a }) ?? [];
    if (b) startCompare({ path: a }, { path: b });
  } });
appAction('compareFolders', { title: 'Compare folders...', hint: 'Two folders in the folder pane, each file marked as equal, different or on one side only: pick the left one, then the right one', group: 'files',
  run: async () => {
    const a = await host('pickFolder', {});
    if (!a) return;
    const b = await host('pickFolder', { at: a });
    if (b) startFolderCompare(a, b);
  } });
appAction('compareNext', { title: 'Next difference', hint: 'Comparing: the next difference below the cursor, in both files', group: 'edit', enabled: comparing, run: () => compareGo(1) });
appAction('comparePrevious', { title: 'Previous difference', hint: 'Comparing: the previous difference above the cursor, in both files', group: 'edit', enabled: comparing, run: () => compareGo(-1) });
appAction('compareAlign', { title: 'Align the cursor lines', hint: 'Comparing: the left cursor line and the right cursor line are compared as each other\'s match, and what follows from there; on a tied pair: untied', group: 'edit', enabled: comparing, run: () => compareAlign() });
appAction('compareSwap', { title: 'Swap the compared files', hint: 'Comparing: left and right change places', group: 'view', enabled: comparing, run: () => compareSwap() });
appAction('compareClose', { title: 'Leave the compare', hint: 'The panes as they were before the compare', group: 'view', enabled: comparing, run: () => stopCompare() });
toggleAction('compareWhitespace', { title: 'Compare: ignore whitespace', hint: 'Spaces and tabs: their amount inside a line and all of them at the ends; an empty line against none', group: 'view' },
  () => !!setting('compareWhitespace'), () => setSetting('compareWhitespace', !setting('compareWhitespace')));
toggleAction('compareCase', { title: 'Compare: ignore case', hint: 'Upper and lower case count as the same', group: 'view' },
  () => !!setting('compareCase'), () => setSetting('compareCase', !setting('compareCase')));
toggleAction('compareStrip', { title: 'Compare: line strip', hint: 'Below the panes: the cursor line and its match, one above the other', group: 'view' },
  () => setting('compareStrip') !== false, () => setSetting('compareStrip', setting('compareStrip') === false), ['show', 'hide']);
appAction('back', { title: 'Back in the window', hint: 'To the tab and file shown before, like a browser (also Ctrl + the mouse back button)', group: 'tabs', run: () => commands.back() });
appAction('forward', { title: 'Forward in the window', hint: 'Again forward through the tabs and files (also Ctrl + the mouse forward button)', group: 'tabs', run: () => commands.forward() });
// The places the cursor jumped from in the document (places.js).
appAction('positionBack', { title: 'Position back', hint: 'The cursor back to where it was before its last jump in this document (go to line, a find, a bookmark, Ctrl+Home, a click far away); also the mouse back button', group: 'edit', run: () => stepPlace(-1) });
appAction('positionForward', { title: 'Position forward', hint: 'Again forward after Position back; also the mouse forward button', group: 'edit', run: () => stepPlace(1) });

toggleAction('split', { title: 'Editor and preview', hint: 'The editor and the preview both (the preview at its place), or the editor alone', group: 'view',
  enabled: () => !!activeTab() && !notText(activeTab().doc) }, () => activeTab()?.mode === 'split', () => togglePreview());
toggleAction('editor', { title: 'Editor', hint: 'Show or hide the editor (at least one of editor and preview stays)', group: 'view',
  enabled: () => !!activeTab() && !notText(activeTab().doc) }, () => !!activeTab() && activeTab().mode !== 'preview', () => setSwitch('editor'), ['show', 'hide']);
toggleAction('preview', { title: 'Preview', hint: 'Show or hide the preview (at least one of editor and preview stays)', group: 'view',
  enabled: () => !!activeTab() && !activeTab().doc.binary }, () => !!activeTab() && activeTab().mode !== 'edit', () => setSwitch('preview'), ['show', 'hide']);
// The preview's place in its editor pane (docs/plans/executed/PLAN-docking.md 3.4c): per editor pane, kept in the window's
// layout (previewPlace, previewPlace2); the active pane's (the splitter's right-click menu: its own pane's, app.js).
const PREVIEW_PLACES = [['right', 'Preview at the right'], ['left', 'Preview at the left'], ['top', 'Preview above'], ['bottom', 'Preview below']];
for (const [place, title] of PREVIEW_PLACES)
  appAction(`preview.${place}`, { title, hint: 'Where the preview is in this document pane when editor and preview both show (also the right-click on the line between them)', group: 'view',
    checked: () => previewPlace(panes[state.activePane]) === place, run: () => setPreviewPlace(panes[state.activePane], place) });
toggleAction('outline', { title: 'Outline', hint: 'The headings (or procedures, classes, ...) at the right of the active pane; click one to go there (each pane has its own, also its button in the tab strip)', group: 'view',
  enabled: () => hasOutline(activeDoc()) }, () => outlineOn(panes[state.activePane]), () => commands.outline(), ['show', 'hide']);
toggleAction('wrap', { title: 'Wrap long lines', hint: 'In the editor (code blocks in the preview: Options > Settings, Preview)', group: 'view' },
  () => setting('wrap'), () => setWrap(!setting('wrap')));
appAction('messages', { title: 'Messages...', hint: 'What showed at the bottom of this window since it opened, with the time and the document (also a click on a message)', group: 'view',
  run: () => showMessages() });
appAction('locateCursor', { title: 'Locate the cursor', hint: 'Rings shrink onto every cursor, in the editor and in the preview, in both panes when two show; a cursor out of view gets a marker at that edge (also a short tap on Ctrl)', group: 'view',
  enabled: () => !!(editorPane() ?? panes[state.activePane])?.active, run: () => locateCursor(editorPane({ from: 'menu' }) ?? panes[state.activePane]) });
toggleAction('overviewMark', { title: 'Scroll bar marks', hint: 'Show or hide this kind of mark on the editor\'s scroll bar', group: 'view',
  variants: [['find'], ['occurrences'], ['changes'], ['git'], ['bookmarks'], ['highlights'], ['compare']],
  variantTitles: { find: 'Scroll bar marks: find matches', occurrences: 'Scroll bar marks: occurrences', changes: 'Scroll bar marks: unsaved changes', git: 'Scroll bar marks: git changes', bookmarks: 'Scroll bar marks: bookmarks', highlights: 'Scroll bar marks: highlights', compare: 'Scroll bar marks: compare differences' } },
  ([name]) => setting('overview.' + name) !== false,
  ([name]) => setSetting('overview.' + name, setting('overview.' + name) === false), ['show', 'hide']);
toggleAction('ruler', { title: 'Ruler', hint: 'Above the editor: the columns, the column of the cursor, column guides, tab stops and helper lines (click it for one)', group: 'view' },
  () => rulerShown(), () => setSetting('ruler', !rulerShown()), ['show', 'hide']);
toggleAction('sidebar', { title: 'Dock area at the left', hint: 'Open or close the dock area at the left (the Folder and Search panes, unless you moved them)', group: 'view' },
  () => document.body.dataset.sidebar === 'on', () => commands.sidebar(), ['show', 'hide']);
// The dock areas (docks.js): open or close one; closed, its strip with the panes' tabs stays.
for (const [side, name] of [['Left', 'left'], ['Right', 'right'], ['Bottom', 'bottom']])
  appAction('dock.toggle' + side, { title: `Dock area: ${name}, open / close`, hint: `Open or close the dock area at the ${name} (closed, its strip with the tabs of its panes stays)`, group: 'view',
    run: () => toggleDock(name) });
appAction('folders', { title: 'Folders', hint: 'The folder pane, with the keyboard in it', group: 'view', run: () => focusTree() });
// The keyboard to another part or pane; the focused one has a border (app.js: The focused part).
appAction('focusPart', { title: 'Part', hint: 'The keyboard to the next / previous part of this document: editor, preview and outline, each when shown (one not shown is passed)', group: 'view',
  variants: [[1], [-1]], variantTitles: { 1: 'Next part (editor, preview, outline)', '-1': 'Previous part' }, run: ([dir = 1]) => nextPart(+dir) });
appAction('focusPane', { title: 'Pane', hint: 'The keyboard to the next / previous pane: the sidebar (when shown), the first document, the second (when shown)', group: 'view',
  variants: [[1], [-1]], variantTitles: { 1: 'Next pane (sidebar, documents)', '-1': 'Previous pane' }, run: ([dir = 1]) => nextPane(+dir) });
appAction('otherDocPane', { title: 'Other document pane', hint: 'The keyboard to the other document pane (when shown), in the part it had last', group: 'view',
  run: () => otherDocPane() });
appAction('searchView', { title: 'Search', hint: 'The search in the sidebar', group: 'view', run: () => startSearch() });
// The window's layout as the default for new projects, or back to that default (docs/plans/executed/PLAN-settings-layers.md).
appAction('layoutSaveDefault', { title: 'Save layout as default', group: 'view',
  hint: 'This window\'s layout (sidebar, outline, panes, bars, gutter, ...) becomes the one a new project starts with',
  run: () => saveLayoutAsDefault() });
appAction('layoutResetDefault', { title: 'Reset layout to default', group: 'view',
  hint: 'This window\'s layout back to the default one; its tabs and folder stay', run: () => resetLayoutToDefault() });
appAction('layoutUseFrom', { title: 'Use layout of...', group: 'view',
  hint: 'The layout of another window, or of a project with no window open, for this window; its tabs and folder stay',
  run: async ([kind, id, name]) => {
    if (kind) return useLayoutFrom(kind, id, name);
    openPopupMenu(await layoutSourceItems(), innerWidth / 2 - 150, innerHeight / 3);   // from F1: the same list
  } });
appAction('paneOrientation.set', { title: 'Document panes', hint: 'The two document panes left and right, or top and bottom', group: 'view',
  variants: [['v'], ['h']], variantTitles: { v: 'Document panes left and right', h: 'Document panes top and bottom' },
  checked: ([o]) => state.orient === o, run: ([o]) => state.orient === o || commands.orient() });
const paneAction = (name, title, run, enabled = () => bothShown()) =>
  appAction(name, { title, group: 'view', enabled, run: () => { menuPaneIndex = state.activePane; run(); } });
paneAction('paneHide', 'Hide this document pane', () => commands.paneHide());
paneAction('paneHideOther', 'Hide the other document pane', () => commands.paneHideOther());
paneAction('paneClose', 'Close this document pane', () => commands.paneClose());
paneAction('paneCloseOther', 'Close the other document pane', () => commands.paneCloseOther());
paneAction('paneShow', 'Show the hidden document pane', () => showHiddenPane(), () => state.hidden !== null);
appAction('tabBar.set', { title: 'Tab bar', hint: 'Tabs that do not fit: one row that scrolls, one row with a menu for the tabs out of view, or several rows', group: 'view',
  variants: [['scroll'], ['menu'], ['rows']],
  variantTitles: { scroll: 'Tab bar: one row that scrolls', menu: 'Tab bar: one row, a menu for the rest', rows: 'Tab bar: several rows' },
  checked: ([kind]) => setting('tabBar') === kind, run: ([kind]) => setSetting('tabBar', kind) });
toggleAction('formatBar', { title: 'Formatting bar', hint: 'The bar with bold, headings, lists, tables, ... above the editor', group: 'view' },
  () => setting('formatBar'), () => commands.formatBar(), ['show', 'hide']);
appAction('searchReplace', { title: 'Replace in files', hint: 'The search in the sidebar with its Replace row: in the selection, the file, the open files or the folder; per match, per file or all, with a preview', group: 'view', run: () => startReplace() });
appAction('searchInFiles', { title: 'Search in files', hint: 'In the file, the open files or the folder; codes ^p ^t ^? ^# ^$ ^w ^^', group: 'view', run: () => startSearch() });
// In the editor (it has the focus) the zoom is the editor font size; elsewhere the preview zoom.
const editorFocused = () => panes.some(p => p.cm?.hasFocus());
// The zoom is per screen (the monitor the window is on), on top of the settings' base (docs/plans/executed/PLAN-settings-layers.md).
appAction('zoomIn', { title: 'Zoom in', hint: 'On this screen: the editor font size in the editor, else the preview (also Ctrl+mouse wheel)', group: 'view',
  run: () => editorFocused() ? editorSizeBy(1) : zoomBy(1) });
appAction('zoomOut', { title: 'Zoom out', hint: 'On this screen: the editor font size in the editor, else the preview', group: 'view',
  run: () => editorFocused() ? editorSizeBy(-1) : zoomBy(-1) });
appAction('zoomReset', { title: 'Zoom 100%', hint: 'This screen back to the zoom of every screen (the settings): the editor font in the editor, else the preview', group: 'view',
  run: () => zoomReset(editorFocused()) });
appAction('zoomEveryScreen', { title: 'Zoom: use on every screen', hint: 'This screen\'s zoom (editor font and preview) becomes the settings\' one; no screen keeps its own', group: 'view',
  run: () => zoomOnEveryScreen() });
toggleAction('theme', { title: 'Day / night', hint: 'Light or dark, for all windows', group: 'view' },
  () => state.theme === 'dark', () => commands.theme(), ['night', 'day']);
toggleAction('compareScroll', { title: 'Scroll both document panes together', hint: 'By source line', group: 'view', enabled: () => bothShown() },
  () => state.sync, () => commands.sync());
appAction('levelPanes', { title: 'Level the document panes', hint: 'Level the two document panes so they start scrolling from the same line number', group: 'view',
  enabled: () => bothShown() && keepsDistance(), run: () => levelPanes() });
appAction('split', { title: 'This document in the other pane too', hint: 'The file in the other document pane too, at the same place, with its own cursor and scroll position; both edit it', group: 'view',
  run: () => splitToOther() });
appAction('commands', { title: 'Keyboard shortcuts and commands', hint: 'This list; Enter runs the selected command', group: 'view', run: () => showPalette() });
appAction('about', { title: 'About LexPen', hint: 'Version and libraries', group: 'view', run: () => showAbout() });

// Go to line: a line number (or line:column); the cursor goes there, the line in the middle when it was out of view.
// Ctrl+Down / Ctrl+Up (virtual.js scrollLine): the text a line, the cursor along with the setting scrollMovesCursor.
appAction('scrollLine.down', { title: 'Scroll down a line', hint: 'The text moves up a line, the view showing one line further down; the cursor stays on its line unless Ctrl+Up / Ctrl+Down move the cursor along (setting); then with Shift: select along', group: 'edit', editor: true, move: true,
  run: (_, { pane, extend }) => scrollLine(pane.cm, 1, extend) });
appAction('scrollLine.up', { title: 'Scroll up a line', hint: 'The text moves down a line, the view showing one line further up; the cursor stays on its line unless Ctrl+Up / Ctrl+Down move the cursor along (setting); then with Shift: select along', group: 'edit', editor: true, move: true,
  run: (_, { pane, extend }) => scrollLine(pane.cm, -1, extend) });
// The character picker (charpicker.js), at the character after the cursor.
appAction('insertCharacter', { title: 'Insert character', hint: 'A picker like the Windows Character Map: the characters of the editor font, search by code, entity or name, gather some and insert them', group: 'edit', editor: true,
  run: (_, { pane }) => openCharPicker(pickerCode(charAtCursor(pane.cm))) });
// Word completion (complete.js): keywords, the document's words, snippets.
appAction('complete', { title: 'Complete word', hint: 'A list of what completes the word before the cursor: the keywords of the language, the words of the document (an @word list for @ and the like), its snippets; Enter or Tab inserts', group: 'edit', editor: true,
  run: (_, { pane }) => showCompletion(pane) });
// +n / -n (or +-n): that many lines down / up from the cursor. With relative line numbers the field starts as "+"
// with the caret after it: a number goes down, -n up, Backspace and a number to that line.
// Go to definition, find references (definitions.js; docs/plans/executed/PLAN-code-intelligence.md).
appAction('goToDefinition', { title: 'Go to definition', hint: 'The definition of the name at the cursor (in the open files and the folder, its subfolders too; a list when there are more), shown in the other pane: this document stays as it is', group: 'edit', editor: true,
  run: (_, { pane }) => goToDefinition(pane, 'other') });
appAction('goToDefinitionHere', { title: 'Go to definition in this tab', hint: 'As Go to definition, shown in this tab instead of this document (in a new tab beside it when this document has unsaved changes); Back returns here', group: 'edit', editor: true,
  run: (_, { pane }) => goToDefinition(pane, 'tab') });
appAction('goToDefinitionNewTab', { title: 'Go to definition in a new tab', hint: 'As Go to definition, shown in a new tab beside this one in this pane: this document stays open; Back returns here', group: 'edit', editor: true,
  run: (_, { pane }) => goToDefinition(pane, 'newTab') });
appAction('findReferences', { title: 'Find references', hint: 'The name at the cursor (without what qualifies it) searched for in the folder, whole word, in the Search panel', group: 'edit', editor: true,
  run: (_, { pane }) => findReferences(pane) });
appAction('goToLine', { title: 'Go to line', hint: 'A line number, or line:column; +n or -n: that many lines down or up; the cursor goes there', group: 'edit', editor: true,
  run: async (_, { pane }) => {
    if (pane.active?.doc.large) return largeAskLine(pane);   // the file's lines, not the window's (largefile.js)
    const cm = pane.cm, here = cm.getCursor();
    const relative = setting('lineNumberCount') === 'relative' && setting('lineNumbers') !== 'none';
    const answer = relative
      ? await askName(`Go to line (1 to ${cm.lineCount()}; +n down, -n up)`, '+', 'A line number, +n or -n, or with :column', [1, 1])
      : await askName(`Go to line (1 to ${cm.lineCount()})`, String(here.line + 1), 'A line number, +n or -n, or with :column');
    if (answer === null || answer === '' || answer === '+') return;
    const m = answer.match(/^(\+?)\s*(-?)\s*(\d+)\s*(?:[:,]\s*(\d+))?$/);
    if (!m) return toast(`Not a line number: ${answer}`);
    const target = m[1] || m[2] ? here.line + 1 + (m[2] ? -m[3] : +m[3]) : +m[3];
    const line = Math.min(Math.max(target, 1), cm.lineCount()) - 1;
    const ch = m[4] ? Math.min(Math.max(+m[4], 1) - 1, cm.getLine(line).length) : 0;
    cm.setCursor(CodeMirror.Pos(line, ch));
    revealFound(cm, CodeMirror.Pos(line, ch));
    cm.focus();
  } });
// Select inside brackets (brackets.js): what lies between the pair or word set at the cursor. No key.
appAction('selectAll', { title: 'Select all', hint: 'The whole text (also Ctrl+A, the editor\'s own key)', group: 'edit', editor: true,
  run: (_, { pane }) => pane.cm.execCommand('selectAll') });
appAction('selectLine', { title: 'Select line', hint: 'The text of the cursor line, without its line break (a macro copies the line alone with it)', group: 'edit', editor: true,
  run: (_, { pane }) => { const cm = pane.cm, l = cm.getCursor().line; cm.setSelection({ line: l, ch: 0 }, { line: l, ch: cm.getLine(l).length }); } });
appAction('selectInsideBrackets', { title: 'Select inside brackets', hint: 'Between the pair the highlight shows: ( ), begin ... end, a string', group: 'edit', editor: true,
  run: (_, { pane }) => { selectInsideBrackets(pane.cm); pane.cm.focus(); } });
// The opener / closer of that pair: the cursor before the opener or after the closer, so the next press goes on to
// the pair around it. With Shift: select to there.
appAction('goToOpenBracket', { title: 'Go to opening bracket', hint: 'Of the pair the highlight shows (begin of begin ... end); with Shift: select to it', group: 'edit', editor: true, move: true,
  run: (_, { pane, extend }) => { goToBracket(pane.cm, 'open', extend); pane.cm.focus(); } });
appAction('goToCloseBracket', { title: 'Go to closing bracket', hint: 'Of the pair the highlight shows (end of begin ... end); with Shift: select to it', group: 'edit', editor: true, move: true,
  run: (_, { pane, extend }) => { goToBracket(pane.cm, 'close', extend); pane.cm.focus(); } });
// The { } block around the cursor (brackets.js braceBlock; docs/plans/executed/PLAN-json-blocks.md): in JSON the object;
// strings, arrays and other pairs passed over; again: the block around it.
appAction('goToOpenBrace', { title: 'Go to opening brace of the block', hint: 'The { of the { } block around the cursor (in JSON: the object), strings and other pairs passed over; again: of the block around it; with Shift: select to it', group: 'edit', editor: true, move: true,
  run: (_, { pane, extend }) => { goToBrace(pane.cm, 'open', extend); pane.cm.focus(); } });
appAction('goToCloseBrace', { title: 'Go to closing brace of the block', hint: 'The } of the { } block around the cursor (in JSON: the object), strings and other pairs passed over; again: of the block around it; with Shift: select to it', group: 'edit', editor: true, move: true,
  run: (_, { pane, extend }) => { goToBrace(pane.cm, 'close', extend); pane.cm.focus(); } });
appAction('selectBraceBlock', { title: 'Select the block with its braces', hint: 'The { } block around the cursor, { and } included (in JSON: the object); again: the block around it', group: 'edit', editor: true,
  run: (_, { pane }) => { selectBraceBlock(pane.cm); pane.cm.focus(); } });
// Multiple cursors (cursors.js): the current occurrence of the find bar's text, else of the selection. Also from the
// find field (after Ctrl+F, Enter), on that pane's editor.
const occurrenceAction = (kind, title, hint) => appAction('cursor' + kind[0].toUpperCase() + kind.slice(1), { title, hint, group: 'edit', editor: true,
  run: (_, { pane }) => occurrence(pane, kind),
  field: el => { const pane = panes.find(p => p.find?.el.contains(el) && p.cm && p.el.dataset.mode !== 'preview'); return pane ? occurrence(pane, kind) : PASS; } });
occurrenceAction('add', 'Add occurrence as cursor', 'The current occurrence of the selection (or the find text) joins the cursors; then the next one is current');
occurrenceAction('next', 'Next occurrence', 'The current occurrence moves on, without adding it');
occurrenceAction('previous', 'Previous occurrence', 'The current occurrence moves back, without adding it');
occurrenceAction('remove', 'Remove occurrence', 'The current occurrence leaves the cursors; the next one is current (none: the previous one)');
occurrenceAction('clear', 'Clear added cursors', 'Only the current occurrence stays selected');
// Tab stops and helper lines on the ruler (ruler.js), per document: a column (tabAdd 10), else the cursor's column.
appAction('tabAdd', { title: 'Add tab stop', hint: 'A tab stop at a column (tabAdd 10), without one at the column of the cursor: Tab goes there (a helper line there becomes a tab stop)', group: 'edit', editor: true,
  run: (params, { pane }) => tabAddAction(pane, params) });
appAction('tabRemove', { title: 'Remove tab stop', hint: 'The tab stop at a column (tabRemove 10), without one at the column of the cursor', group: 'edit', editor: true,
  run: (params, { pane }) => tabRemoveAction(pane, params) });
appAction('tabClear', { title: 'Clear tab stops', hint: 'All tab stops of this document (the helper lines stay)', group: 'edit', editor: true,
  run: (_, { pane }) => clearTabs(paneDoc(pane)) });
appAction('helperAdd', { title: 'Add helper line', hint: 'A helper line at a column (helperAdd 10), without one at the column of the cursor: it only shows (a tab stop there becomes a helper line)', group: 'edit', editor: true,
  run: (params, { pane }) => helperAddAction(pane, params) });
appAction('helperRemove', { title: 'Remove helper line', hint: 'The helper line at a column (helperRemove 10), without one at the column of the cursor', group: 'edit', editor: true,
  run: (params, { pane }) => helperRemoveAction(pane, params) });
appAction('helperClear', { title: 'Clear helper lines', hint: 'All helper lines of this document (the tab stops stay)', group: 'edit', editor: true,
  run: (_, { pane }) => clearLines(paneDoc(pane), 'helper') });
// Line commands (lines.js): the lines of the cursors and selections, one undo step each. Moving with a key starts move
// mode: Up / Down move on, PgUp / PgDn a page, Esc stops.
appAction('duplicateLines', { title: 'Duplicate lines', hint: 'The lines of the cursors or selections again, below them; the cursor on the copy', group: 'edit', editor: true,
  run: (_, { pane }) => duplicateLines(pane.cm) });
for (const [name, dir, title] of [['moveLinesUp', -1, 'Move lines up'], ['moveLinesDown', 1, 'Move lines down']])
  appAction(name, { title, hint: `The lines of the cursors or selections past the line ${dir < 0 ? 'above' : 'below'}; with a key: then Up / Down move them on, PgUp / PgDn a page, Esc stops (an arrow up and down in the gutter)`, group: 'edit', editor: true,
    run: (_, { pane, from }) => { if (moveLinesBy(pane.cm, dir) && from === 'key') startLineMove(pane); } });
appAction('deleteLines', { title: 'Delete lines', hint: 'The lines of the cursors or selections removed; the cursor on the line after them', group: 'edit', editor: true,
  run: (_, { pane }) => deleteLines(pane.cm) });
appAction('joinLines', { title: 'Join lines', hint: 'The next line onto this one (with a selection: its lines), the indentation between them becoming one space', group: 'edit', editor: true,
  run: (_, { pane }) => joinLines(pane.cm) });
appAction('indentMore', { title: 'Indent', hint: 'The lines of the cursor or selection one indent step right', group: 'edit', editor: true,
  run: (_, { pane }) => { pane.cm.execCommand('indentMore'); pane.cm.focus(); } });
appAction('indentLess', { title: 'Outdent', hint: 'The lines of the cursor or selection one indent step left', group: 'edit', editor: true,
  run: (_, { pane }) => { pane.cm.execCommand('indentLess'); pane.cm.focus(); } });
appAction('find', { title: 'Find', hint: 'In this pane: the editor or the preview; with text selected in the editor, only within it', group: 'edit', run: () => findKey('open') });
appAction('findNext', { title: 'Find next', hint: 'The next match of the find bar, or the next result of the Search pane: whichever was used last (its F3 tag lit); with an empty or hidden find bar: show it', group: 'edit', run: () => f3Step(1) });
appAction('findPrevious', { title: 'Find previous', hint: 'The match before, or the result before: as Find next', group: 'edit', run: () => f3Step(-1) });
appAction('replace', { title: 'Replace', hint: 'The find bar with its replace row, in the editor; with text selected, only within it', group: 'edit', run: () => findKey('replace') });
// The find bar's Replace all (docs/plans/executed/PLAN-find-bar-replace.md): Alt+A while the bar has the focus; no key elsewhere.
appAction('replaceAll', { title: 'Replace all', hint: 'In the find bar: all matches in the selection or the file, one undo step (Alt+A in the bar)', group: 'edit', run: () => findKey('replaceAll') });
// ---------- Clipboards ----------
// 0 is the Windows clipboard, 1 to 9 are LexPen's own (ClipboardStore.cs, shared by all windows). Copy, cut
// and paste work on the active one. With the Windows clipboard, a key is left to the editor, the preview or
// the input it is pressed in (they copy and paste themselves); the menu goes through the host, which reads
// and writes the clipboard without the page having to ask for permission. A find box or the search
// always uses the Windows clipboard.
// columns: which numbered clipboards hold a block; windowsColumn: the Windows clipboard does (the host says so on every
// change, so a paste knows at once; column.js).
const clips = { active: 0, previews: Array(10).fill(''), columns: Array(10).fill(false), windowsColumn: false };
const inInput = () => !!document.activeElement?.matches('input, textarea, select') && !document.activeElement.closest('.CodeMirror');
const focusedEditor = () => panes.find(p => p.cm?.hasFocus() && p.active && p.el.dataset.mode !== 'preview') ?? null;

// What to copy: a block (column.js), the editor's selection (nothing selected: the cursor's line, as the editor does),
// else the selection in the preview.
function textToCopy(pane) {
  if (!pane) return getSelection().toString();
  const cm = pane.cm;
  if (blockOf(cm)) return blockText(cm, pane.active.doc.eol);
  return cm.getSelection() || cm.getLine(cm.getCursor().line) + '\n';
}

// A block goes on the clipboard marked as one (the Windows clipboard: MSDEVColumnSelect), so paste puts it back as a column.
// n: the clipboard (0: the Windows clipboard), the active one when not given.
function putOnClipboard(text, column = false, n = clips.active) {
  if (!text) return;
  if (n === 0) host('clipboardSetText', { text, column });
  else host('clipSet', { n, text, column });
}

// A key with the Windows clipboard is left to the editor, except on a block: the marker needs the host.
const editorCopies = (ctx, pane, n) => ctx.from === 'key' && n === undefined && clips.active === 0 && !(pane?.cm && blockOf(pane.cm));

// Copy, Cut and Paste: on the active clipboard, or with a clipboard's number (0: the Windows clipboard, 1 to 9) on that
// one once, the active one staying (the ribbon's lists, a key: ["pasteClip", 3]; docs/plans/executed/PLAN-ribbon.md).
const clipVariants = [[], ...Array.from({ length: 10 }, (_, n) => [n])];
const clipTitles = (base, word) => Object.fromEntries([['', base],
  ...Array.from({ length: 10 }, (_, n) => [n, `${base} ${word} ${n === 0 ? 'Windows clipboard' : 'clipboard ' + n}`])]);
const clipNumber = params => Number.isInteger(params[0]) && params[0] >= 0 && params[0] <= 9 ? params[0] : undefined;

appAction('copyClip', { title: 'Copy', hint: 'To the active clipboard; with a number: to that clipboard', group: 'edit',
  variants: clipVariants, variantTitles: clipTitles('Copy', 'to'), run: (params, ctx) => {
  const n = clipNumber(params), pane = ctx.from === 'key' ? focusedEditor() : editorPane(ctx);
  if (ctx.from === 'key' && n === undefined && inInput() || editorCopies(ctx, pane, n)) return PASS;
  putOnClipboard(textToCopy(pane), !!(pane?.cm && blockOf(pane.cm)), n ?? clips.active);
} });
appAction('cutClip', { title: 'Cut', hint: 'To the active clipboard; with a number: to that clipboard', group: 'edit', editor: true,
  variants: clipVariants, variantTitles: clipTitles('Cut', 'to'), run: (params, ctx) => {
  const n = clipNumber(params);
  if (editorCopies(ctx, ctx.pane, n)) return PASS;
  const cm = ctx.pane.cm;
  if (cm.getOption('readOnly')) return;
  const block = !!blockOf(cm);
  putOnClipboard(textToCopy(ctx.pane), block, n ?? clips.active);
  if (block) clearBlock(cm);
  else if (cm.somethingSelected()) cm.replaceSelection('');
  else {
    const line = cm.getCursor().line;
    cm.replaceRange('', CodeMirror.Pos(line, 0), line < cm.lastLine() ? CodeMirror.Pos(line + 1, 0) : CodeMirror.Pos(line));
  }
} });
// Not async: the key handler must see PASS itself, not a promise of it. The key with the Windows clipboard is the
// editor's own paste (a block or column mode: onNativePaste, column.js). As a column, or a line per selection: pasteText.
appAction('pasteClip', { title: 'Paste', hint: 'From the active clipboard; with a number: from that clipboard', group: 'edit', editor: true,
  variants: clipVariants, variantTitles: clipTitles('Paste', 'from'), run: (params, ctx) => {
  const given = clipNumber(params);
  if (ctx.from === 'key' && given === undefined && clips.active === 0) return PASS;
  return (async () => {
    const n = given ?? clips.active, text = n === 0 ? await host('clipboardText') : await host('clipGet', { n });
    pasteText(ctx.pane.cm, text, n === 0 ? clips.windowsColumn : clips.columns[n]);
  })();
},
  // In a text field (find, the search, ...): the Windows clipboard by the field's own paste, another one inserted
  // here (one line: a field has no line breaks), with the field's undo and input event.
  field: el => {
    if (clips.active === 0) return PASS;
    host('clipGet', { n: clips.active }).then(text => {
      if (!text || document.activeElement !== el) return;
      if (typeof noteFieldPaste === 'function') noteFieldPaste(el);   // recording a macro (macros.js)
      document.execCommand('insertText', false, String(text).replace(/\r?\n/g, ' '));
    });
  } });
// Exchange (docs/plans/executed/PLAN-exchange-with-clipboard.md): the clipboard's text read first, then the selection put on
// the clipboard (as Cut), then the text read pasted in its place (as Paste), selected, so the same again swaps back;
// one undo step. Nothing selected or an empty clipboard: nothing, with a message (never half of it).
appAction('clipboard.exchange', { title: 'Exchange with clipboard', hint: 'The clipboard\'s text takes the selection\'s place and the selection goes onto the clipboard; again: back',
  group: 'edit', editor: true, variants: clipVariants, variantTitles: { ...clipTitles('Exchange', 'with'), '': 'Exchange with clipboard' }, run: async (params, { pane }) => {
  const cm = pane.cm;
  if (cm.getOption('readOnly')) return;
  const block = !!blockOf(cm);
  if (!block && !cm.somethingSelected()) return toast('Select text to exchange with the clipboard.');
  const n = clipNumber(params) ?? clips.active, text = n === 0 ? await host('clipboardText') : await host('clipGet', { n });
  if (!text) return toast('The clipboard is empty.');
  const marked = n === 0 ? clips.windowsColumn : clips.columns[n];
  putOnClipboard(textToCopy(pane), block, n);
  cm.operation(() => pasteText(cm, text, marked, true));
} });
appAction('clipboardSelect', { title: 'Clipboard', hint: 'Copy, cut and paste work on it until another one is chosen', group: 'clipboard',
  variants: Array.from({ length: 10 }, (_, n) => [n]),
  variantTitles: Object.fromEntries(Array.from({ length: 10 }, (_, n) => [n, n === 0 ? 'Windows clipboard' : 'Clipboard ' + n])),
  checked: ([n]) => clips.active === n, run: ([n]) => host('clipSelect', { n }) });
appAction('clipboardClear', { title: 'Clear clipboard', hint: 'The active clipboard emptied (the Windows clipboard too, when it is the active one)', group: 'clipboard',
  run: () => host('clipClear', { n: clips.active }) });
appAction('clipboardList', { title: 'Clipboards', hint: 'The list of clipboards with the start of their text; choose one', group: 'clipboard',
  run: () => showClipboardList() });
appAction('clipboards.pane', { title: 'Manage clipboards...', hint: 'The clipboards with the start of their text, the active one marked; a click makes one active', group: 'clipboard',
  dropDown: () => clipboardItems(),   // on the ribbon as a drop-down (ribbon.js): the clipboards to choose from
  run: () => openClipboardsPane() });   // app.js
appAction('pasteImage', { title: 'Paste image', hint: 'A picture or image files on the Windows clipboard; asks how to link them', group: 'edit',
  editor: true, enabled: () => !!editorPane() && !activeDoc()?.language, run: async (_, { pane }) => {
    const found = await host('clipboardImage');
    if (!found.paths?.length && !found.png) return toast('No picture or image file on the Windows clipboard.');
    await insertImages(pane, [], found.paths || [], true, found.png);
  } });
appAction('undo', { title: 'Undo', group: 'edit', editor: true, run: (_, { pane }) => pane.cm.undo() });
appAction('redo', { title: 'Redo', group: 'edit', editor: true, run: (_, { pane }) => pane.cm.redo() });
// ---------- Column mode and blocks (column.js) ----------
toggleAction('columnMode', { title: 'Column mode', hint: 'A drag and Shift+arrows select a block; typing, Backspace and Delete work on every line of it; paste goes in as a column (COL in the bottom bar)',
  group: 'edit', editor: true }, () => column.on, () => setColumnMode(!column.on));
appAction('blockSelect', { title: 'Select a block', hint: 'Grows or shrinks a block (a column selection) from the cursor, also without column mode',
  group: 'edit', editor: true, variants: [['up'], ['down'], ['left'], ['right']],
  variantTitles: { up: 'Select a block: up', down: 'Select a block: down', left: 'Select a block: left', right: 'Select a block: right' },
  run: ([dir], { pane }) => editorMonospaced() ? extendBlock(pane.cm, dir)
    : toast('A block needs a monospaced editor font (Options > Settings > Editor view > Font and colours).') });
appAction('selectionEnd', { title: 'Position of cursor in selection', hint: "The cursor moves to another side of the selection, the selection stays: a block's left / right edge or top / bottom line (two of them reach any corner), a selection's start (left, up) or end (right, down)",
  group: 'edit', editor: true, variants: [['left'], ['right'], ['up'], ['down']],
  variantTitles: { left: 'Position of cursor in selection: left / start', right: 'Position of cursor in selection: right / end',
    up: 'Position of cursor in selection: top / start', down: 'Position of cursor in selection: bottom / end' },
  run: ([side], { pane }) => selectionEndTo(pane.cm, side) });
appAction('convertMenu', { title: 'Convert menu at the cursor', hint: 'The conversions (case, tabs and spaces, whitespace at line ends), as a menu at the cursor; also the Convert button of the bar', group: 'format',
  editor: true, run: (_, { pane }) => openPopupAtCursor(pane, CONVERT_ITEMS) });
toggleAction('overwrite', { title: 'Insert / overwrite', hint: 'Typing replaces the character at the cursor (OVR in the bottom bar)', group: 'edit', editor: true },
  () => !!editorPane()?.cm?.state.overwrite, (_, { pane }) => { pane.cm.toggleOverwrite(); updateStatus(); });

// ---------- Settings (Options > Settings: the settings window) ----------
appAction('settings', { title: 'Settings...', hint: 'Every setting, searchable; a change applies at once in every window', group: 'settings',
  run: () => openToolPane('settings', 'openSettings') });   // its window, or docked (app.js)
appAction('chooseLanguage', { title: 'Language...', hint: 'Of the active tab: colouring, outline, bar and actions (also a click on the language in the bottom bar)', group: 'view',
  enabled: () => !!activeDoc(), run: () => showLanguageList() });
// The active tab's language without the list (a macro, a key): by a pack's id, name, alias or extension, case ignored
// (languageByName: setLanguage "csv", "CSV", "tsql"); as chosen from the list (languages.js setLanguage).
appAction('setLanguage', { title: 'Set language', hint: 'Of the active tab, by its name (case ignored), without the list: setLanguage "csv"', group: 'view',
  enabled: () => !!activeDoc(), run: ([name], ctx) => {
    const doc = activeDoc(), id = languageByName(name);
    if (doc && id) return setLanguage(doc, id);
    const why = !doc ? 'there is no document to set the language of' : `there is no language "${name ?? ''}"`;
    if (ctx.from === 'macro' && typeof MacroError === 'function') throw new MacroError(why);
    toast(why[0].toUpperCase() + why.slice(1) + '.', true);
  } });
appAction('tabOrder.set', { title: 'Document order', hint: 'Recently used, or the order of the tab bar', group: 'settings',
  variants: [['recent'], ['tabs']], variantTitles: { recent: 'Next document in recently used order', tabs: 'Next document in tab bar order' },
  checked: ([order]) => setting('tabOrder') === order, run: ([order]) => setSetting('tabOrder', order) });
toggleAction('backup', { title: 'Keep a backup when saving', hint: 'The old file becomes name.ext.bak (overwritten at the next save)', group: 'settings' },
  () => setting('backup'), () => setSetting('backup', !setting('backup')));
appAction('findWrap.set', { title: 'Find: at the end of the file', hint: 'Stop with a message, go on from the top, or go on and stop where the search started', group: 'settings',
  variants: [['end'], ['around'], ['origin']],
  variantTitles: { end: 'Find: stop at the end', around: 'Find: go on from the top', origin: 'Find: go on, stop where the search started' },
  checked: ([mode]) => setting('findWrap') === mode, run: ([mode]) => setSetting('findWrap', mode) });
toggleAction('findShared', { title: 'One find for both panes', hint: 'Both panes share one find (Ctrl+F); off: each pane has its own', group: 'settings' },
  () => setting('findShared'), () => commands.findShared());
toggleAction('lineBreaks', { title: 'Single line break starts a new line', hint: 'In the preview; off: a single line break joins the lines, as in GitHub files', group: 'settings' },
  () => setting('lineBreaks'), () => commands.lineBreaks());
toggleAction('movePinned', { title: 'Move pinned tabs when closing a pane or window', hint: 'To the main pane / another open window of the same project; off, they keep the pane open or close with the window', group: 'settings' },
  () => setting('movePinned'), () => setSetting('movePinned', !setting('movePinned')));
// Fonts: with a font name or a size in points (''/0: the default); without one (F1) the list opens.
for (const [name, title, hint] of [
  ['editorFont', 'Editor font', 'Monospaced fonts first'], ['editorSize', 'Editor font size', 'In points; also Ctrl+mouse wheel in the editor'],
  ['editorLine', 'Editor line height', 'Times the font size'],
  ['appFont', 'App font', 'Menus, tabs, panes, bars and dialogs'], ['appSize', 'App font size', 'In points'],
  ['statusFont', 'Bottom bar font', 'Line and column, encoding, language, ...; default: the app font'],
  ['statusSize', 'Bottom bar font size', 'In points; default: as the app\'s small texts'],
]) {
  appAction(name, { title, hint, group: 'settings',
    checked: ([value]) => value !== undefined && fontSetting(name) === value,
    run: ([value]) => value === undefined ? showFontList(name) : setFontSetting(name, value) });
}

// The rows of the settings window (settings.html), in its groups and order: the setting's name in
// settings.json, its kind (toggle, choice, font, size) and, for a choice, its options. Title and hint come
// from the action of the same name where there is one. Sent to the host at start (settingDefs).
// The settings window shows a tab per group, in this order; the rows of a group in their order below.
const SETTING_GROUPS = ['General', 'Files', 'Editor', 'Editor view', 'Preview', 'Outline', 'Tabs', 'Find', 'App', 'Keys', 'Languages'];
// Words the rows of Jump to a line are searched for by: what one is doing, not "jump".
const JUMP_KEYWORDS = 'find search goto go to cursor caret show scroll centre center';
const SETTING_ROWS = [
  { name: 'languageNames', group: 'Languages', kind: 'names', title: 'Names of languages',
    hint: 'A name after a markdown fence (```bash) or in a block, and the language it is: bash=tcc, cmd=batch. Before the languages\' own names and aliases' },
  { name: 'newWindowProject', group: 'General', sub: 'Windows', kind: 'choice', title: 'A new window',
    hint: 'In which project a new window will be created (per virtual desktop)',
    options: () => [['new', 'New project'], ['same', 'Project of recent window']] },
  { name: 'keepUnnamedProjects', group: 'General', sub: 'Windows', kind: 'toggle', title: 'Keep unnamed projects',
    hint: 'Windows with files but with an unnamed project ("Project n") are kept for reopening',
    hintOff: 'Windows with files for unnamed projects ("Project n") are not remembered for reopening' },
  // WebView2's Voice typing in a document's right-click menu (docs/plans/executed/PLAN-menu-structure.md 3.5; MainForm.cs).
  { name: 'voiceTyping', group: 'General', sub: 'Right-click menu', kind: 'toggle', title: 'Voice typing',
    hint: 'The right-click menu of a document offers Voice typing (More tools > Voice typing)',
    hintOff: 'No Voice typing in the right-click menu of a document' },
  // The project for viewing (docs/plans/executed/PLAN-view-window.md): Explorer's View in LexPen opens files there.
  { name: 'viewProject', group: 'General', sub: 'Viewing', kind: 'project', title: 'Project for viewing',
    hint: 'View in LexPen (Explorer) opens files and folders in this project. A normal project: what you change there (panes, colours) stays for the next view' },
  // The project for comparing (docs/plans/executed/PLAN-compare-project.md): Explorer's Compare to opens there.
  { name: 'compareProject', group: 'General', sub: 'Viewing', kind: 'project', title: 'Project for comparing',
    none: 'The project "Compare" (made on the first compare)', more: [[-1, 'Same project as Viewing']],
    hint: 'Compare to (Explorer) opens its compare in this project. Opening a file never lands there; a compare started inside LexPen stays in its window' },
  { name: 'viewReadOnly', group: 'General', sub: 'Viewing', kind: 'toggle', title: 'Viewed documents read-only',
    hint: 'A file View in LexPen opens is read-only; to change it, take off Read-only in its tab menu',
    hintOff: 'A file View in LexPen opens can be edited at once' },
  { name: 'viewReset', group: 'General', sub: 'Viewing', kind: 'buttons', title: 'Reset to view layout',
    hint: 'The project for viewing gets the view layout again: one window, one pane, no sidebar, outline, formatting bar or ruler, every tab in the preview. Its tabs stay',
    buttons: [['Reset to view layout', 'viewReset']] },
  // LexPen as a Windows preview handler (docs/plans/56-PLAN-preview-handler.md 3.5, 3.8): registered how (how it is now, read
  // from Windows: a live row), its day and night, apart from LexPen's.
  { name: 'previewer', group: 'General', sub: 'Previewer', kind: 'choice', live: true, title: 'LexPen as a previewer',
    hint: 'Programs that show previews (Explorer\'s preview pane) may show files in LexPen. Which file types: File types (App > Windows Explorer)',
    hints: { none: 'Not registered: no program shows files in LexPen, and LexPen\'s start leaves it so',
      user: 'Registered for you: Explorer and other programs show files in LexPen; programs that only take previewers for everyone (Outlook) do not',
      all: 'Registered for you and listed for everyone on this computer, as Outlook needs; changing that asks for administrator rights. The file types stay each user\'s own' },
    options: () => [['none', 'Not registered'], ['user', 'For the current user only'], ['all', 'For everyone on this computer']] },
  { name: 'previewerMode', group: 'General', sub: 'Previewer', kind: 'choice', title: 'Day / night of the previewer',
    hint: 'LexPen in Explorer\'s preview pane (and other programs that show previews): as Windows is, or always day or night. Its Day / Night button switches until Windows changes (always day or night: until LexPen ends)',
    options: () => [['windows', 'As Windows'], ['light', 'Always day'], ['dark', 'Always night']] },
  { name: 'previewerThemeLight', group: 'General', sub: 'Previewer', kind: 'choice', title: 'Theme of the previewer in day mode',
    hint: 'For the whole previewer, its bar and its preview. As LexPen: the theme LexPen\'s own windows have in day mode',
    options: () => [['', 'As LexPen'], ...themeOptions()] },
  { name: 'previewerThemeDark', group: 'General', sub: 'Previewer', kind: 'choice', title: 'Theme of the previewer in night mode',
    hint: 'For the whole previewer, its bar and its preview. As LexPen: the theme LexPen\'s own windows have in night mode',
    options: () => [['', 'As LexPen'], ...themeOptions()] },
  // How a host may give the previewer its file (3.1): the host chooses among those offered, in its own order.
  { name: 'previewerFile', group: 'General', sub: 'Previewer', kind: 'toggle', title: 'Take a file by its path',
    note: 'How programs may hand the previewer a file; each picks among those checked. A stream keeps no marks, no Edit...',
    hint: 'A program that shows previews may give the file by its path (IInitializeWithFile): its bookmarks, highlights and language are kept, Edit... works',
    hintOff: 'Not offered: a program gives the file another way (item or stream), or LexPen shows no preview there' },
  { name: 'previewerItem', group: 'General', sub: 'Previewer', kind: 'toggle', title: 'Take a file as a shell item',
    hint: 'A program may give the file as a shell item (IInitializeWithItem): a file on disk by its path, as above; one in a zip by its content',
    hintOff: 'Not offered: a program gives the file another way (path or stream), or LexPen shows no preview there' },
  { name: 'previewerStream', group: 'General', sub: 'Previewer', kind: 'toggle', title: 'Take a file as a stream',
    hint: 'A program may give only the content (IInitializeWithStream; Outlook\'s attachments): shown, but nothing is kept and Edit... is off. Programs that prefer a stream take it before the path: switch this off to get the path there',
    hintOff: 'Not offered: a program that has only the content (Outlook\'s attachments) shows no LexPen preview; one that prefers a stream gives the path or the item instead. None of the three offered: no LexPen preview anywhere' },
  { name: 'followWindows', group: 'General', sub: 'Theme', kind: 'toggle', title: 'Follow Windows',
    hint: 'Light or dark follows Windows (Settings > Personalization > Colors); the Day / Night button switches until Windows changes',
    hintOff: 'A change between light and dark in Windows does not switch the mode of LexPen' },
  { name: 'themeLight', group: 'General', sub: 'Theme', kind: 'choice', title: 'Theme of the app in light mode',
    hint: 'Your own themes: themes\\ in the data folder. The editor and the preview can have a theme of their own (Editor view, Preview)',
    options: () => themeOptions() },
  { name: 'themeDark', group: 'General', sub: 'Theme', kind: 'choice', title: 'Theme of the app in dark mode',
    hint: 'A theme with a light base works too', options: () => themeOptions() },
  { name: 'titleBarColours', group: 'General', sub: 'Theme', kind: 'choice', title: 'Title bar and window border',
    hint: 'The title bar of LexPen\'s windows, its text and the line around the window (Windows 11), active and not active',
    options: () => [['windows', 'Windows\' own colours'], ['theme', 'The theme\'s colours']] },
  { name: 'theme', group: 'General', sub: 'Theme', kind: 'choice', title: 'Day / night when not following Windows',
    hint: 'Also the Day / night button', options: () => [['light', 'Day (light mode)'], ['dark', 'Night (dark mode)']] },
  { name: 'tabSize', group: 'Editor', sub: 'Tabs', kind: 'choice', title: 'Tab size',
    hint: 'Where the tab stops are: Tab after text goes to the next one, and a tab after text is shown that wide. A language can set its own (tabSize)',
    options: () => Array.from({ length: 16 }, (_, i) => [i + 1, String(i + 1)]) },
  { name: 'indentSize', group: 'Editor', sub: 'Tabs', kind: 'choice', title: 'Indent size',
    hint: 'Where the indent stops are: Tab in the indentation of a line, Indent / Outdent, and a tab in the indentation is shown that wide. A language can set its own (indentSize)',
    options: () => Array.from({ length: 16 }, (_, i) => [i + 1, String(i + 1)]) },
  // The ribbon (docs/plans/executed/PLAN-ribbon.md, ribbon.js): what the top bar shows, and the ribbon's look.
  { name: 'commandBar', group: 'Editor view', sub: 'Menu and ribbon', kind: 'choice', title: 'Menu and ribbon',
    hint: 'The menus, the ribbon (its tab names in the menus\' place), or both (the ribbon under the menus); also View > Ribbon',
    options: () => [['menu', 'Menu'], ['ribbon', 'Ribbon only'], ['both', 'Menu and ribbon']] },
  { name: 'altOpens', group: 'Editor view', sub: 'Menu and ribbon', kind: 'choice', title: 'Alt opens',
    hint: 'With the ribbon only: Alt shows the ribbon\'s key tips (a letter per tab, then per button), or the menus in the tab names\' place',
    options: () => [['tips', 'Ribbon key tips'], ['menu', 'Menu']], showWhen: { name: 'commandBar', value: 'ribbon' } },
  // docs/plans/executed/PLAN-ribbon-height-and-collapse.md; its height: the grip under the group names
  // (Layout: ribbonRow).
  { name: 'ribbonShow', group: 'Editor view', sub: 'Menu and ribbon', kind: 'choice', title: 'Show the ribbon',
    hint: 'Only when wanted: its tab names stay; Alt (the ribbon only), a drag down from the tab names or a click on one slides it over the document, and it goes away after a button. Also Ctrl+F1 and the button at the ribbon\'s right end',
    options: () => [['always', 'Always'], ['onDemand', 'Only when wanted']], showWhen: { name: 'commandBar', value: ['ribbon', 'both'] } },
  { name: 'ribbonGroupNames', group: 'Editor view', sub: 'Menu and ribbon', kind: 'toggle', title: 'Group names on the ribbon',
    hint: 'Each group\'s name under it (the ribbon a line taller)', hintOff: 'No group names: dividers only, the name as their tooltip' },
  { name: 'ribbonLabelWidth', group: 'Editor view', sub: 'Menu and ribbon', kind: 'range', range: [8, 60, 1], unit: ' characters', title: 'Longest button label',
    hint: 'In characters: a longer label is cut off with "..." (a large button\'s after two lines of half this); the tooltip has it whole',
  },
  // Hex (hexview.js, docs/plans/executed/PLAN-hex-view.md).
  { name: 'hexBytesPerLine', group: 'Editor view', sub: 'Hex', kind: 'range', range: [4, 64, 1], unit: ' bytes', title: 'Bytes on a line',
    hint: 'Hex: how many bytes each line shows (the offset, their hex digits and their characters)' },
  { name: 'hexGroup', group: 'Editor view', sub: 'Hex', kind: 'range', range: [0, 32, 1], unit: ' bytes', title: 'Extra space after every',
    hint: 'Hex: an extra space after every so many bytes, in the hex digits and the characters alike; 0: none' },
  { name: 'formatBar', group: 'Editor view', kind: 'toggle',
    hint: 'The bar with bold, headings, lists, tables, ... is shown above the editor (also View > Formatting bar)',
    hintOff: 'No formatting bar above the editor; its commands stay in the menus and on their keys (View > Formatting bar shows it)' },
  { name: 'wrap', group: 'Editor view', kind: 'toggle',
    hint: 'Long lines wrap at the edge',
    hintOff: 'Long lines run on past the edge and scroll sideways' },
  { name: 'editorFont', group: 'Editor view', sub: 'Font and colours', kind: 'font' },
  { name: 'editorSize', group: 'Editor view', sub: 'Font and colours', kind: 'size', base: () => ptOf(EDITOR_PX) + ' pt' },
  { name: 'editorLine', group: 'Editor view', sub: 'Font and colours', kind: 'choice',
    options: () => [[0, `Default (${EDITOR_LINE})`], ...LINE_HEIGHTS.map(n => [n, String(n)])] },
  { name: 'editorThemeLight', group: 'Editor view', sub: 'Font and colours', kind: 'choice', title: 'Theme for the editor in light mode',
    hint: 'Same as the app, or a theme of its own', options: () => [['', 'Same as the app'], ...themeOptions()] },
  { name: 'editorThemeDark', group: 'Editor view', sub: 'Font and colours', kind: 'choice', title: 'Theme for the editor in dark mode',
    hint: 'Same as the app, or a theme of its own (as an editor that stands out from the bars and the preview)',
    options: () => [['', 'Same as the app'], ...themeOptions()] },
  { name: 'showWhitespace', group: 'Editor view', sub: 'Invisible characters', kind: 'toggle', title: 'Show spaces and tabs',
    hint: 'In the editor: a space as a small dot, a tab as an arrow (theme colour: whitespace)',
    hintOff: 'Spaces and tabs are not marked in the editor' },
  { name: 'showLineEnds', group: 'Editor view', sub: 'Invisible characters', kind: 'toggle', title: 'Show line ends',
    hint: 'In the editor: \u00B6 at the end of a line for CRLF, \u240A for LF (theme colour: whitespace)',
    hintOff: 'Line ends are not marked in the editor' },
  { name: 'showSpecialChars', group: 'Editor view', sub: 'Invisible characters', kind: 'toggle', title: 'Show characters that cannot be seen',
    hint: 'Control characters (0x1B), invisible signs (U+200B) and bytes the encoding of the file could not read (0xAB, red) are shown as their code in a box; each is still one character',
    hintOff: 'Characters that cannot be seen are shown as a small red dot; a byte the encoding of the file could not read is kept and written back all the same' },
  { name: 'bracketHighlight', group: 'Editor view', sub: 'Brackets', kind: 'choice', title: 'The pair at the cursor: marked with',
    hint: 'The innermost pair or word set (begin ... end) around the cursor; one without its match in another colour',
    options: () => [['colour', 'A background colour'], ['underline', 'An underline (the colour of the find box)'], ['off', 'Not marked']] },
  { name: 'indentGuides', group: 'Editor view', sub: 'Indent guides', kind: 'choice', title: 'Indent guides',
    hint: 'A thin line at the indent of every enclosing line, from the indent to the unindent: in the comment colour, a colour per level, one colour (below) or none',
    options: () => [['comment', 'In the colour of comments'], ['rainbow', 'A colour per level'], ['colour', 'One colour (below)'], ['off', 'None']] },
  { name: 'indentGuideColour', group: 'Editor view', sub: 'Indent guides', kind: 'colour', title: 'Indent guides: the one colour',
    hint: 'When the indent guides are in one colour: that colour, a colour of the theme (it follows the theme) or one you pick',
    options: () => GUIDE_COLOURS },
  { name: 'indentGuideIntensity', group: 'Editor view', sub: 'Indent guides', kind: 'range', range: [0, 100, 5], unit: '%',
    title: 'Indent guides: intensity', hint: 'Intensity of the indent guides shown in the editor, whatever their colour: higher means brighter, lower fades them into the background' },
  { name: 'indentGuideCursor', group: 'Editor view', sub: 'Indent guides', kind: 'toggle', title: 'The guide of the block at the cursor highlighted',
    hint: 'The guide of the block the cursor is in is drawn in its own colour (below), also when the indent guides are off',
    hintOff: 'The guide of the block the cursor is in looks like the other guides (with the indent guides off: none)' },
  { name: 'indentGuideCursorColour', group: 'Editor view', sub: 'Indent guides', kind: 'colour', title: 'The guide at the cursor: colour',
    hint: 'When the guide of the block at the cursor is highlighted: its colour, a colour of the theme (it follows the theme) or one you pick',
    options: () => GUIDE_COLOURS },
  { name: 'indentGuideCursorIntensity', group: 'Editor view', sub: 'Indent guides', kind: 'range', range: [0, 100, 5], unit: '%',
    title: 'The guide at the cursor: intensity', hint: 'When the guide of the block at the cursor is highlighted: its intensity; higher means brighter, lower fades it into the background' },
  { name: 'closeBrackets', group: 'Editor', sub: 'Brackets', kind: 'toggle', title: 'Close brackets and quotes while typing',
    hint: 'An opening sign adds its closer; typing the closer before one steps over it; Backspace removes an empty pair. Signs only, never words',
    hintOff: 'Brackets and quotes are typed as they are: nothing is added' },
  { name: 'outlineMerged', group: 'Outline', kind: 'toggle', title: 'Outline: groups together, by line',
    hint: 'The outline lists all entries in line order, the groups mixed',
    hintOff: 'The outline has a header per group, its entries in line order' },
  { name: 'outlineBullets', group: 'Outline', kind: 'toggle', title: 'Outline: a bullet in the colour of the group',
    hint: 'Show a bullet in the colour of its group in front of every entry of a language with groups',
    hintOff: 'No bullets in front of the entries' },
  { name: 'sneakTheme', group: 'Outline', kind: 'choice', title: 'Theme of the sneak preview',
    hint: 'A long click on an outline entry shows it while the button is held: in the editor\'s own theme with a tint, or in a theme of its own (a light one next to a dark editor)',
    options: () => [['', 'The editor\'s theme, tinted'], ...themeOptions()] },
  { name: 'leftWraps', group: 'Editor', sub: 'Cursor', kind: 'toggle', title: 'Left at the start of a line goes to the line above',
    hint: 'At the first column, Left (and Shift+Left) goes on to the end of the line above',
    hintOff: 'At the first column, Left (and Shift+Left) stays at the start of the line' },
  { name: 'homeStop', group: 'Editor', sub: 'Cursor', kind: 'toggle', title: 'Home key goes to the first column',
    hint: 'Home key sets the cursor at the first column',
    hintOff: 'Home key sets the cursor at the first non-whitespace character on the line; a second Home goes to the first column' },
  { name: 'scrollMovesCursor', group: 'Editor', sub: 'Cursor', kind: 'toggle', title: 'Ctrl+Up / Ctrl+Down move the cursor along',
    hint: 'Ctrl+Down scrolls the text a line and the cursor goes a line down with it, keeping its place on the screen (Ctrl+Up the other way); at the end of the text the cursor still goes on to the last line. With Shift the selection goes along',
    hintOff: 'Ctrl+Down scrolls the text a line and the cursor stays on its line, also when that line leaves the view (Ctrl+Up the other way)' },
  { name: 'jumpLines', group: 'Editor', sub: 'Cursor', kind: 'range', range: [1, 100, 1], unit: ' lines', title: 'A jump: a move of more than',
    hint: 'How far the cursor must move, without typing, for the place it left to be kept for Position back (Ctrl+Alt+-). A found item is always kept, however close' },
  { name: 'scrollMargin', group: 'Editor', sub: 'Cursor', kind: 'choice', title: 'Scroll sideways before the edge',
    hint: 'The editor scrolls left or right when the cursor comes this many columns from the edge (on keys, not on a click); without wrapping',
    options: () => [1, 2, 4, 8, 12, 16, 24, 32].map(n => [n, n === 1 ? '1 column' : n + ' columns']) },
  { name: 'virtualSpace', group: 'Editor', sub: 'Cursor', kind: 'toggle', title: 'Cursor past the end of the line',
    hint: 'Up, Down and a click keep the cursor in its column even after the end of a line; typing there fills the line with spaces first. Only with a monospaced editor font',
    hintOff: 'On a shorter line the cursor stops at its end (Up and Down return to the column on a longer line). Column mode still goes past the end' },
  { name: 'completeDelay', group: 'Editor', sub: 'Completion', kind: 'range', range: [0, 2000, 100], unit: ' ms', title: 'Show completions after a pause in typing',
    hint: 'After typing a word character and stopping this long, the list of completions opens by itself; 0: only with Ctrl+Space' },
  // Where the view puts a place jumped to: a find, a search result, a compare difference, a bookmark, a highlight, Go
  // to line, a click in the outline (revealFound in app.js).
  { name: 'revealInView', group: 'Editor', sub: 'Jump to a line', kind: 'choice', title: 'A line already in view', keywords: JUMP_KEYWORDS,
    hint: 'A find, a search result, the next compare difference, a bookmark, a highlight, Go to line, a click in the outline: when the line is already on screen. In the editor and in the preview alike',
    options: () => [['stay', 'The view stays (unless it is within the lines kept from the edge)'], ['center', 'Centred']] },
  { name: 'revealOutOfView', group: 'Editor', sub: 'Jump to a line', kind: 'choice', title: 'A line out of view', keywords: JUMP_KEYWORDS,
    hint: 'When the line is not on screen: the view scrolls to it',
    options: () => [['keep', 'The lines kept from the edge (the top going up, the bottom going down)'], ['center', 'Centred']] },
  { name: 'revealLines', group: 'Editor', sub: 'Jump to a line', kind: 'range', range: [0, 20, 1], unit: ' lines', title: 'Lines kept from the edge',
    keywords: JUMP_KEYWORDS,
    hint: 'A line jumped to comes no closer than this many lines to the top or bottom of the view (fewer on a low view); in the preview the lines of the text shown there' },

  { name: 'sortPreviewLines', group: 'Editor', sub: 'Sort', kind: 'choice', title: 'Sort preview: the first',
    hint: 'The preview in the Sort panel sorts only this many lines (records in a CSV) from the start of what is sorted, so it stays quick on a large file; Apply sorts all of it',
    options: () => [...[50, 100, 200, 500, 1000].map(n => [n, n + ' lines']), [0, 'All (slow on a large file)']] },
  { name: 'sortLineIntensity', group: 'Editor', sub: 'Sort', kind: 'range', range: [10, 100, 5], unit: '%',
    title: 'Sort key lines: intensity', hint: 'Intensity of the lines in the editor that show the sort keys while the Sort panel is shown: lower makes them fainter, so they stand apart from the cursor; the key worked on at this intensity, the others fainter' },
  { name: 'sortPreviewWarn', group: 'Editor', sub: 'Sort', kind: 'choice', title: 'Warn when the sort preview takes',
    hint: 'A preview that takes this long or longer shows a line above it with the time it took and the setting above',
    options: () => [[0, 'Never'], ...[1, 2, 3, 5, 10].map(n => [n, n + (n === 1 ? ' second' : ' seconds') + ' or longer'])] },
  { name: 'locateCursor', group: 'Editor view', sub: 'Locate the cursor', kind: 'toggle', title: 'A short tap on Ctrl shows where the cursor is',
    hint: 'A short tap on Ctrl: rings shrink onto every cursor, in the colour of the find box; a cursor out of view gets a marker at that edge with its line number (also View > Locate the cursor)',
    hintOff: 'A tap on Ctrl does nothing; View > Locate the cursor still shows where the cursor is' },
  { name: 'locateCursorTap', group: 'Editor view', sub: 'Locate the cursor', kind: 'choice', title: 'The longest tap on Ctrl',
    hint: 'Ctrl held longer, or with another key, a click or the mouse wheel, is not a tap',
    options: () => [200, 300, 400, 500, 700, 1000].map(n => [n, n + ' ms']) },
  { name: 'locateCursorJump', group: 'Editor view', sub: 'Locate the cursor', kind: 'toggle', title: 'A double tap on Ctrl scrolls to the cursor',
    hint: 'When a short tap on Ctrl shows the cursor: two quick taps scroll the editor to the cursor (with several: the main one), then show where it is',
    hintOff: 'When a short tap on Ctrl shows the cursor: two quick taps show it as one tap does; the editor does not scroll' },
  { name: 'ruler', group: 'Editor view', sub: 'Ruler and column guides', kind: 'toggle', title: 'The ruler above the editor',
    hint: 'The ruler above the editor shows the columns, the column of the cursor and the guides; a click sets a tab stop (Tab goes there) or a helper line (only shows), right-click for the panel. Kept per file. Only with a monospaced editor font',
    hintOff: 'No ruler (View > Ruler shows it); the tab stops and helper lines of a file still show in the text, and Tab still stops at the tab stops' },
  { name: 'columnGuideStart', group: 'Editor view', sub: 'Ruler and column guides', kind: 'choice', title: 'Column guide: the first one after',
    hint: 'A faint line after this many characters (also right-click on the ruler)', options: () => [[0, 'None'], ...[2, 4, 8, 10, 20, 40, 72, 80, 100, 120].map(n => [n, n + ' characters'])] },
  { name: 'columnGuideStep', group: 'Editor view', sub: 'Ruler and column guides', kind: 'choice', title: 'Column guides: then every',
    hint: 'After the first one, a guide every so many characters', options: () => [[0, 'None (only the first)'], ...[2, 4, 8, 10, 20, 40].map(n => [n, n + ' characters'])] },
  { name: 'columnGuideExtra', group: 'Editor view', sub: 'Ruler and column guides', kind: 'choice', title: 'Column guide: one more after',
    hint: 'One guide of its own, as at 80', options: () => [[0, 'None'], ...[72, 80, 100, 120, 132].map(n => [n, n + ' characters'])] },
  { name: 'columnGuideColour', group: 'Editor view', sub: 'Ruler and column guides', kind: 'colour', title: 'Column guides: colour',
    hint: 'The colour of the column guides: a colour of the theme (it follows the theme) or one you pick', options: () => GUIDE_COLOURS },
  { name: 'columnGuideIntensity', group: 'Editor view', sub: 'Ruler and column guides', kind: 'range', range: [0, 100, 5], unit: '%',
    title: 'Column guides: intensity', hint: 'Intensity of the column guides shown in the editor: higher means brighter, lower fades them into the background' },
  { name: 'helperLineIntensity', group: 'Editor view', sub: 'Ruler and column guides', kind: 'range', range: [0, 100, 5], unit: '%',
    title: 'Helper lines: intensity', hint: 'Intensity of the helper lines (set on the ruler) shown in the editor: higher means brighter, lower fades them into the background. A colour from Other colour... is drawn as picked' },
  { name: 'tabStopIntensity', group: 'Editor view', sub: 'Ruler and column guides', kind: 'range', range: [0, 100, 5], unit: '%',
    title: 'Tab stops: intensity', hint: 'Intensity of the tab stop lines shown in the editor: higher means brighter, lower fades them into the background. Their handles on the ruler keep full colour; a colour from Other colour... is drawn as picked' },
  { name: 'inlineCodeIntensity', group: 'Editor view', sub: 'Inline code', kind: 'range', range: [0, 200, 5], unit: '%',
    title: 'Inline code: intensity', hint: 'A piece of code within a line of text is shown in a rounded box, in the editor and in the preview alike, in the theme colour for inline code. 100%: that colour; lower fades it into the background (0%: no box), higher takes it further from the background' },
  { name: 'highlightStyle', group: 'Editor view', sub: 'Highlight', kind: 'choice', title: 'A highlight',
    hint: 'How a highlighted part of the text shows (comparing: the part of the other side that matches a selection): the text keeps its colours either way',
    options: () => [['background', 'A background colour'], ['underline', 'Underlined']] },
  { name: 'highlightColour', group: 'Editor view', sub: 'Highlight', kind: 'colour', title: 'Highlight: colour',
    hint: 'The background or the underline of a highlight: a colour of the theme (it follows the theme; the highlight colour of the theme is yellow) or one you pick',
    options: () => GUIDE_COLOURS },
  { name: 'highlightIntensity', group: 'Editor view', sub: 'Highlight', kind: 'range', range: [0, 200, 5], unit: '%',
    title: 'Highlight: intensity', hint: '100%: the colour itself; lower fades it into the background, higher takes it further from the background (brighter on a dark theme, deeper on a light one)' },
  { name: 'lineNumbers', group: 'Editor view', sub: 'Gutter', kind: 'choice',
    options: () => [['none', 'None'], ['tens', 'Every 10 (a dash at 5, a dot on the others)'], ['all', 'Every line']] },
  { name: 'lineNumberCount', group: 'Editor view', sub: 'Gutter', kind: 'choice',
    options: () => [['absolute', 'Absolute'], ['relative', 'Relative to the cursor']] },
  { name: 'gutter.cursor', group: 'Editor view', sub: 'Gutter', kind: 'toggle', title: 'Show cursor location in the gutter',
    hint: 'The gutter of the cursor\'s line in the colour the ruler shows the cursor\'s column in (every cursor\'s line with more cursors)',
    hintOff: 'The cursor\'s line is not marked in the gutter' },
  ...[['bookmarks', 'Bookmarks'], ['changes', 'Change markers'], ['git', 'Git markers'], ['folds', 'Fold markers'], ['highlights', 'Highlights'], ['occurrences', 'Occurrences']]
    .map(([n, title]) => ({ name: 'gutter.' + n, group: 'Editor view', sub: 'Gutter', kind: 'toggle', title,
      hint: { highlights: 'The lines with a highlight: the right edge of the gutter in the highlight colour', occurrences: 'The line numbers of lines with an occurrence (the Occurrences bar) in its colour; the first one marked as the first occurrence is', bookmarks: 'The gutter shows bookmarks 1 to 9 and unnumbered ones', changes: 'The gutter marks the lines changed since the last save',
        git: 'The gutter marks the lines changed since the last commit (a click shows the old text)', folds: 'The gutter has a marker to fold headings, code blocks and braces' }[n],
      hintOff: { highlights: 'No highlight strip in the gutter', occurrences: 'The line numbers are not marked for occurrences', bookmarks: 'No bookmark column in the gutter; bookmarks are kept and their keys still work', changes: 'No change markers in the gutter',
        git: 'No git markers in the gutter', folds: 'No fold markers in the gutter' }[n] })),
  { name: 'overviewWidth', group: 'Editor view', sub: 'Scroll bars', kind: 'range', range: [10, 40, 2], unit: ' px', title: 'Scroll bars: width',
    hint: 'How wide the editor\'s scroll bars are (the horizontal one as high); the marks on the vertical one take their share of it' },
  ...[['find', 'Find matches'], ['occurrences', 'Occurrences'], ['changes', 'Unsaved changes'], ['git', 'Git changes'], ['bookmarks', 'Bookmarks'], ['highlights', 'Highlights'], ['compare', 'Compare differences']]
    .map(([n, title]) => ({ name: 'overview.' + n, group: 'Editor view', sub: 'Scroll bars', kind: 'toggle', title: 'Marks: ' + title.toLowerCase(),
      hint: { find: 'The scroll bar marks the lines with a match of the find bar', occurrences: 'The scroll bar marks the lines with an occurrence (the Occurrences bar)', changes: 'The scroll bar marks the lines changed since the last save',
        git: 'The scroll bar marks the lines changed since the last commit', bookmarks: 'The scroll bar marks the bookmarks',
        highlights: 'The scroll bar marks the highlights', compare: 'Comparing, the scroll bar marks the differences' }[n],
      hintOff: { find: 'No find matches on the scroll bar', occurrences: 'No occurrences on the scroll bar', changes: 'No unsaved changes on the scroll bar',
        git: 'No git changes on the scroll bar', bookmarks: 'No bookmarks on the scroll bar', highlights: 'No highlights on the scroll bar',
        compare: 'No compare differences on the scroll bar' }[n] })),
  { name: 'ignoreActivationClick', group: 'App', kind: 'toggle', title: 'Ignore the first click on a window that is not in front',
    hint: 'A click on a LexPen window that is not in front only brings it to the front: it does not move the cursor, select or press a button there (the title bar works at once)',
    hintOff: 'A click on a window that is not in front brings it to the front and also acts (moves the cursor, presses the button)' },
  { name: 'logActivationClicks', group: 'App', kind: 'toggle', title: 'Note each ignored first click in View > Messages',
    hint: 'To check the setting above: every click it ignored is noted in View > Messages', hintOff: 'Ignored first clicks are not noted' },
  { name: 'panelBar', group: 'App', kind: 'toggle', title: 'A bottom bar on floating panels',
    hint: 'Each floating panel (Outline, Folder, Characters, ...) says at the bottom which window and document it serves now',
    hintOff: 'Floating panels have no bottom bar' },
  { name: 'explorerCompare', group: 'App', sub: 'Windows Explorer', kind: 'toggle', title: 'Compare entries in Explorer\'s right-click menu',
    hint: "Explorer's right-click menu gets them by what is selected: one file or folder: Select left side to compare, and then Compare to <name>; two: Compare (a file and a folder: the file against the folder's file of the same name); more: none. On Windows 11 under Show more options (or Shift+right-click). They run the LexPen that turned this on (without LexPenShell.dll next to it: Select left side and Compare to, whatever is selected)",
    hintOff: 'No compare entries in Explorer\'s right-click menu' },
  { name: 'explorerView', group: 'App', sub: 'Windows Explorer', kind: 'toggle', title: 'View in LexPen in Explorer\'s right-click menu',
    hint: 'On files and folders: opens them in the project for viewing (General > Viewing), a file in the preview, a folder in the Folder pane',
    hintOff: 'No View in LexPen in Explorer\'s right-click menu' },
  { name: 'explorerEdit', group: 'App', sub: 'Windows Explorer', kind: 'toggle', title: 'Edit in LexPen in Explorer\'s right-click menu',
    hint: 'On files: opens them in the editor (whatever their language opens in), never in the project for viewing',
    hintOff: 'No Edit in LexPen in Explorer\'s right-click menu' },
  { name: 'explorerBackups', group: 'App', sub: 'Windows Explorer', kind: 'toggle', title: 'Delete .bak files in Explorer\'s right-click menu',
    hint: 'On files: Delete .bak file (the backup LexPen made next to it); on folders: Delete all .bak files (also in the folders below it). No question; they go to the Recycle Bin. On a file without a backup it does nothing',
    hintOff: 'No Delete .bak entries in Explorer\'s right-click menu' },
  { name: 'explorerPlace', group: 'App', sub: 'Windows Explorer', kind: 'choice', title: 'The LexPen items in Explorer\'s menu',
    hint: 'Next to each other with a line above and below, or in one item LexPen that opens a submenu with them. On Windows 11 under Show more options (or Shift+right-click)',
    options: () => [['group', 'Next to each other, between two lines'], ['submenu', 'In a submenu LexPen']] },
  // File types (docs/plans/executed/PLAN-file-types.md): which extensions a double-click in Explorer opens in LexPen.
  { name: 'fileTypes', group: 'App', sub: 'Windows Explorer', kind: 'buttons', title: 'File types',
    hint: 'Which file types a double-click in Explorer opens in LexPen, each to edit or to view',
    keywords: 'extension association default app open double-click register', buttons: [['File types...', 'fileTypes']] },
  { name: 'compareWhitespace', group: 'Editor view', sub: 'Compare', kind: 'toggle', title: 'Ignore whitespace',
    hint: 'Comparing, spaces and tabs count only as a separation: their amount inside a line and those at its ends make no difference, nor an empty line against none',
    hintOff: 'Comparing, every space and tab counts' },
  { name: 'compareCase', group: 'Editor view', sub: 'Compare', kind: 'toggle', title: 'Ignore case',
    hint: 'Comparing, upper and lower case count as the same', hintOff: 'Comparing, upper and lower case differ' },
  { name: 'compareStep', group: 'Editor view', sub: 'Compare', kind: 'choice', title: 'Next / previous difference (F7 / Shift+F7)',
    hint: 'Comparing, where F7 and Shift+F7 go when changed lines follow each other; the count in the bar counts the same',
    options: () => [['block', 'The next block of changed lines'], ['line', 'The next changed line, also inside a block']] },
  { name: 'compareStrip', group: 'Editor view', sub: 'Compare', kind: 'toggle', title: 'Line strip',
    hint: 'Comparing, below the panes the cursor line and its match one above the other, the differing characters marked',
    hintOff: 'Comparing, no line strip below the panes' },
  { name: 'csvMaxWidth', group: 'Preview', sub: 'Columns (CSV)', kind: 'range', range: [5, 200, 1], unit: ' characters',
    title: 'Widest column', hint: 'A column of a CSV is as wide as its longest value, up to this; a longer value is cut with ... (the mouse on it shows it whole)' },
  { name: 'csvStickyHeader', group: 'Preview', sub: 'Columns (CSV)', kind: 'toggle', title: 'Header kept at the top',
    hint: 'The column names of a CSV stay at the top while scrolling', hintOff: 'The column names of a CSV scroll away with the rows' },
  { name: 'pdfThreshold', group: 'Preview', sub: 'PDF', kind: 'range', range: [0, 100, 5], unit: '%', title: 'Turn a page round past this brightness',
    hint: 'A PDF that follows the theme: in dark mode a page brighter than this is turned round (dark), in light mode a page darker than this (light); the bar above a PDF and its right-click set it too' },
  { name: 'csvStripes', group: 'Preview', sub: 'Columns (CSV)', kind: 'toggle', title: 'Alternate row colours',
    hint: 'Every other row of a CSV in another colour, so a row is easy to follow', hintOff: 'The rows of a CSV all in the background colour' },
  { name: 'csvStripeColour', group: 'Preview', sub: 'Columns (CSV)', kind: 'colour', title: 'Alternate rows: colour',
    hint: 'A colour of the theme (the preview\'s own when it has one) or one you pick', options: () => GUIDE_COLOURS },
  { name: 'csvStripeIntensity', group: 'Preview', sub: 'Columns (CSV)', kind: 'range', range: [0, 100, 5], unit: '%',
    title: 'Alternate rows: intensity', hint: 'How much of the colour is mixed into the background: 100% the colour itself' },
  { name: 'csvGuess', group: 'Preview', sub: 'Columns (CSV)', kind: 'toggle', title: 'Detect how a CSV is built',
    hint: 'A CSV without a definition: its delimiter, quote, header and column types guessed from its first lines',
    hintOff: 'A CSV without a definition is read with a comma, double quotes and a header line' },
  { name: 'lineBreaks', group: 'Preview', kind: 'toggle',
    hint: 'In the preview, a single line break starts a new line',
    hintOff: 'In the preview, a single line break joins the lines, as in GitHub files (an empty line starts a new paragraph)' },
  { name: 'previewHighlightStyle', group: 'Preview', sub: 'Highlight', kind: 'choice', title: 'A highlight in the preview',
    hint: 'How a highlighted part of the text shows in the preview (the editor has its own: Editor view > Highlight)',
    options: () => [['background', 'A background colour'], ['underline', 'Underlined']] },
  { name: 'previewHighlightColour', group: 'Preview', sub: 'Highlight', kind: 'colour', title: 'Highlight in the preview: colour',
    hint: 'A colour of the theme (the preview\'s own when it has one; the highlight colour of the theme is yellow) or one you pick', options: () => GUIDE_COLOURS },
  { name: 'previewHighlightIntensity', group: 'Preview', sub: 'Highlight', kind: 'range', range: [0, 200, 5], unit: '%',
    title: 'Highlight in the preview: intensity', hint: '100%: the colour itself; lower fades it into the background, higher takes it further from it' },
  { name: 'previewMaxSize', group: 'Preview', kind: 'range', range: [0, 50, 1], unit: ' MB', title: 'A code file larger than this opens without its preview',
    hint: 'It opens in the editor only (the Preview switch shows the preview when wanted); View in LexPen still shows it. 0: no limit, every file opens as its language does' },
  { name: 'previewColourMaxSize', group: 'Preview', kind: 'range', range: [0, 50, 1], unit: ' MB', title: 'A code file larger than this is not coloured in the preview',
    hint: 'Its preview shows the text without colours, which builds faster; the editor colours it all the same. 0: no limit, every preview coloured' },
  { name: 'previewWrap', group: 'Preview', kind: 'toggle', title: 'Wrap long lines in code blocks',
    hint: 'Long lines in the code blocks of the preview wrap at the edge',
    hintOff: 'Long lines in the code blocks of the preview run on and scroll sideways (a line of more than 10000 characters wraps all the same, to keep the preview fast)' },
  { name: 'previewThemeLight', group: 'Preview', kind: 'choice', title: 'Theme for the preview in light mode',
    hint: 'Same as the app, or a theme of its own', options: () => [['', 'Same as the app'], ...themeOptions()] },
  { name: 'previewThemeDark', group: 'Preview', kind: 'choice', title: 'Theme for the preview in dark mode',
    hint: 'Same as the app, or a theme of its own (as a light preview next to a dark editor)',
    options: () => [['', 'Same as the app'], ...themeOptions()] },
  { name: 'zoom', group: 'Preview', kind: 'choice', title: 'Preview zoom', hint: 'Also Ctrl+mouse wheel over a preview',
    options: () => Array.from({ length: 26 }, (_, i) => (5 + i) / 10).map(z => [z, Math.round(z * 100) + '%']) },
  // docs/plans/53-PLAN-elevated-save.md: a save where the user may not write.
  { name: 'elevation', group: 'Files', kind: 'choice', title: 'Saving where administrator rights are needed',
    hint: 'A file in a folder that needs administrator rights (Program Files, Windows): LexPen asks, then Windows asks for the rights. While LexPen closes, one question covers every such file',
    keywords: 'elevated elevation elevate administrator admin permission permissions rights access denied UAC save saving protected',
    options: () => [['short', 'Ask at every save, elevated for that save only'],
      ['keep', 'Ask once, then stay elevated until stopped (Elevated in the status bar; click it to stop)'],
      ['never', 'Never: such a save fails with access denied']] },
  { name: 'openMaxSize', group: 'Files', kind: 'range', range: [0, 1000, 10], unit: ' MB', title: 'Ask before opening a file larger than',
    keywords: 'large big huge size limit too large open read',
    hint: 'Opening a larger file asks first whether to read it: the whole text is held in the editor, so a very large file can be slow. 0: never asks, every file opens' },
  { name: 'backup', group: 'Files', kind: 'toggle',
    hint: 'When saving, the old file becomes name.ext.bak (overwritten at the next save)',
    hintOff: 'Saving overwrites the file; no backup is made' },
  { name: 'highlightsStore', group: 'Files', sub: 'Highlights', kind: 'choice', title: 'Where highlights are kept',
    hint: 'LexPen\'s own store, or a file next to the highlighted one (report.md.lph) that travels with it (a copy, git, a sync); a .lph found next to a file is always read. Switching moves a file\'s highlights when they are written next; the action Move all highlights moves them all now',
    options: () => [['store', 'LexPen\'s own store'], ['beside', 'Next to the file (.lph)']] },
  { name: 'showBackupFiles', group: 'Files', kind: 'toggle', title: 'Show backup files in the folder pane',
    hint: 'The folder pane lists the backup files (name.ext.bak) with the other files',
    hintOff: 'The folder pane leaves out the backup files (name.ext.bak); they stay on disk' },
  { name: 'preloadDefinitions', group: 'Files', kind: 'toggle', title: 'Read the definitions when a folder opens',
    hint: 'A folder opened: its definitions (Go to definition, F12) are read at once in the background, kept in memory only; the bottom bar shows how far',
    hintOff: 'The definitions of the folder are read at the first Go to definition (F12)' },
  { name: 'trimTrailing', group: 'Files', kind: 'toggle', title: 'Remove whitespace at line ends on save',
    hint: 'On save, spaces and tabs at line ends are removed from the whole file, just before it is written (Ctrl+Z after the save gives them back). A language can keep some (markdown: 2) or never trim (trimTrailing)',
    hintOff: 'On save, spaces and tabs at line ends are kept' },
  { name: 'newFileEol', group: 'Files', kind: 'choice', title: 'Line ends of a new file',
    hint: 'A new file, and a file without a line break; a file read keeps its own (the bottom bar shows them, a click changes them)',
    options: () => [['crlf', 'CRLF (Windows)'], ['lf', 'LF (Unix, macOS)'], ['cr', 'CR (old Mac)']] },
  { name: 'newFileLanguageFrom', group: 'Files', kind: 'choice', title: 'Language of a new file',
    hint: 'New file: the language of the document you are in, or always the language below (also when no document is open)',
    options: () => [['active', 'The active document\'s'], ['given', 'The language below']] },
  { name: 'newFileLanguage', group: 'Files', kind: 'choice', title: 'Language of a new file: the given one',
    hint: 'Used when the setting above says so, or when no document is open',
    options: () => PACK_NAMES.map(name => [name, packs[name].name]) },
  { name: 'changedDrafts', group: 'Files', kind: 'choice', title: 'Changed drafts when closing LexPen',
    hint: 'What closing LexPen does with drafts changed since they were opened (closing a draft tab always asks)',
    hints: {
      ask: 'Closing LexPen with changed drafts asks whether to save them as a file or keep them as drafts (closing a draft tab always asks)',
      keep: 'Closing LexPen keeps changed drafts as drafts without a question (closing a draft tab always asks)',
      delete: 'Warning: closing LexPen deletes changed drafts without a question; they cannot be retrieved (closing a draft tab always asks)',
    },
    options: () => [['ask', 'Ask: save or keep as draft'], ['keep', 'Keep as draft'], ['delete', 'Delete (no way back)']] },
  { name: 'tabOrder', group: 'Tabs', kind: 'choice', options: () => [['recent', 'Recently used'], ['tabs', 'Tab bar order']] },
  { name: 'tabBar', group: 'Tabs', kind: 'choice', title: 'Tab bar', hint: 'When the tabs do not fit in one row',
    options: () => [['scroll', 'One row that scrolls'], ['menu', 'One row, a menu for the tabs out of view'], ['rows', 'Several rows']] },
  { name: 'scrollTogether', group: 'Tabs', sub: 'Two panes', kind: 'choice', title: 'Align scrolling by',
    hint: 'Keeping the line distance: Scroll together scrolls the documents as they are aligned now, without putting them on the same line number first (Level does that; Alt + mouse wheel scrolls one pane alone). The same line number: Scroll together always puts the other pane on the same line number',
    options: () => [['distance', 'keeping the line distance'], ['line', 'the same line number']] },
  // docs/plans/executed/PLAN-pinned-tabs-grouped-or-own-row.md
  { name: 'pinnedTabs', group: 'Tabs', kind: 'choice', title: 'Pinned tabs',
    hint: 'Among the others (first), in one tab "Pinned (n)" whose click lists them, or on a row of their own above the others; also in a tab\'s right-click',
    options: () => [['regular', 'Among the others'], ['grouped', 'In one tab'], ['row', 'A row of their own']] },
  { name: 'movePinned', group: 'Tabs', kind: 'toggle',
    hint: 'Closing a pane moves its pinned tabs to the main pane; closing a window moves them to another open window of the same project',
    hintOff: 'Pinned tabs keep their pane open, and close with their window' },
  { name: 'dockTabBar', group: 'Tabs', sub: 'Dock areas', kind: 'choice', title: 'Tab bar of a dock area', hint: 'When the tabs of a dock area (Folder, Search, Outline, ...) do not fit in one row',
    options: () => [['rows', 'Several rows'], ['scroll', 'One row that scrolls']] },
  { name: 'dockTabIntensity', group: 'Tabs', sub: 'Dock areas', kind: 'range', range: [25, 200, 5], unit: '%',
    title: 'Tab bar of a dock area: intensity', hint: 'All its colours: 100% the theme\'s; higher takes the text further from its background and the backgrounds and lines further from the text (in a dark theme the text brighter, the rest darker); lower fades the text towards its background' },
  { name: 'findShared', group: 'Find', sub: 'Find', kind: 'toggle',
    hint: 'Both panes share one find (Ctrl+F)',
    hintOff: 'Each pane has its own find (Ctrl+F), with its own text and options' },
  { name: 'replacePreview', group: 'Find', sub: 'Find', kind: 'toggle', title: 'Preview Replace all',
    hint: 'In the Search panel, Replace all and Replace per file in the selection, the file or the open files show every change in a window first (each with a check box)',
    hintOff: 'Replace all and Replace per file change the open files at once (Ctrl+Z undoes it per file); Preview... still shows the window' },
  { name: 'replacePreviewFiles', group: 'Find', sub: 'Find', kind: 'toggle', title: 'Preview Replace in files',
    hint: 'In the Search panel, Replace all and Replace per file in Files in folder show every change in a window first: files not open are written at once, without undo',
    hintOff: 'Replace all and Replace per file in Files in folder write the files at once, without undo; Preview... still shows the window' },
  { name: 'findWrap', group: 'Find', sub: 'Find', kind: 'choice', title: 'Search: at the end of the file', hint: 'What find / search next (F3) does past the last match (Shift+F3: before the first)',
    options: () => [['end', 'Stop, with a message'], ['around', 'Go on from the top'], ['origin', 'Go on from the top, stop where the search started']] },
  { name: 'findHistory', group: 'Find', sub: 'Find', kind: 'choice', title: 'Searches kept in the history',
    hint: 'The find bar and the search in files share them, the replace field has its own; Up / Down in the field, Alt+Down for the list',
    options: () => [[0, 'None'], [10, '10'], [20, '20'], [50, '50'], [100, '100']] },
  { name: 'findMark', group: 'Find', sub: 'Find', kind: 'choice', title: 'Found text: marked with', hint: 'The matches of find and search, in the editor and the preview',
    options: () => [['background', 'A background colour'], ['outline', 'A box around it (the text keeps its own background)'], ['both', 'Both']] },
  { name: 'findGutter', group: 'Find', sub: 'Find', kind: 'toggle', title: 'Mark the line numbers of lines with found text',
    hint: 'Besides the found text, the line numbers of lines with found text are marked too',
    hintOff: 'The line numbers are not marked; only the found text is' },
  { name: 'occurrences.bar', group: 'Find', sub: 'Occurrences', kind: 'choice', title: 'Show the Occurrences bar',
    hint: 'Never: the occurrences are marked without the bar (View > Occurrences > Show bar opens it, Esc in its field closes it). When an occurrence is active: the bar opens when its field is filled and stays until Clear or its X. Always: in every pane with a document, from the start. Closed by its X, it opens again with the next occurrence',
    options: () => [['never', 'Never'], ['active', 'When an occurrence is active'], ['always', 'Always']] },
  { name: 'occurrences.doubleClick', group: 'Find', sub: 'Occurrences', kind: 'toggle', title: 'A double click shows all occurrences',
    hint: 'A word double-clicked in the editor is marked everywhere (whole word, match case)', hintOff: 'A double click only selects the word' },
  { name: 'occurrences.select', group: 'Find', sub: 'Occurrences', kind: 'toggle', title: 'A selection shows all occurrences',
    hint: 'Every selection you make (of the minimum length below), in the editor or the preview, is marked everywhere',
    hintOff: 'Only Show all occurrences of this selection (right-click, Edit) marks a selection' },
  { name: 'occurrences.minLength', group: 'Find', sub: 'Occurrences', kind: 'range', range: [1, 20, 1], unit: ' characters', title: 'A selection: at least',
    hint: 'How long a selection must be before A selection shows all occurrences marks it' },
  { name: 'occurrences.mark', group: 'Find', sub: 'Occurrences', kind: 'choice', title: 'Found occurrence: marked with',
    hint: 'The occurrences of the Occurrences bar, in the editor and the preview (Find has its own: Found text: marked with)',
    options: () => [['background', 'A background colour'], ['outline', 'A box around it (the text keeps its own background)'], ['both', 'Both']] },
  { name: 'occurrences.first', group: 'Find', sub: 'Occurrences', kind: 'choice', title: 'Found first occurrence',
    hint: 'The first occurrence in the document (most times where it is declared): underlined or boxed in the colour of the find box, its background in that of the current find match',
    options: () => [['underline', 'Underlined'], ['same', 'As a found occurrence'], ['background', 'A background colour'],
      ['outline', 'A box around it'], ['both', 'Background colour and box']] },
  { name: 'appFont', group: 'App', kind: 'font' },
  { name: 'appSize', group: 'App', kind: 'size', base: () => ptOf(APP_PX) + ' pt' },
  { name: 'statusFont', group: 'App', kind: 'font' },
  { name: 'statusSize', group: 'App', kind: 'size', base: () => 'as the app' },
  { name: 'keys', group: 'Keys', kind: 'keys', title: 'Keys', hint: 'Every action and its keys: F1. Your own keys go in your keys.json, on top of the defaults.' },
];

// The themes from the host (look.themes: Light and Dark first, then by name), with their character and marked
// when they are yours: "Dark sand: browner than parchment", "Lighter ocean: a softer blue (yours)".
const themeOptions = () => (look?.themes ?? []).map(t =>
  [t.id, (t.description ? `${t.name}: ${t.description}` : t.name) + (t.mine ? ' (yours)' : '')]);

// General > Open in: a row per language (its pack's "open" unless you choose).
const openInRows = () => PACK_NAMES.map(name => ({
  name: 'openIn.' + name, group: 'Languages', sub: 'Open in', kind: 'choice', title: packs[name].name, default: '',
  hint: (packs[name].extensions ?? []).join(' ') || 'Files you give this language',
  options: () => [['', `As the language says (${({ edit: 'the editor', split: 'editor and preview', preview: 'the preview' })[packs[name].open] ?? 'the editor'})`],
    ['edit', 'The editor'], ['split', 'Editor and preview'], ['preview', 'The preview']],
}));

// Languages > Format: <language>: a row per style attribute the language has (reformat.js), its own value unless
// you choose.
const formatRows = () => PACK_NAMES.filter(name => packs[name].format?.style).flatMap(name =>
  Object.keys(RF_ATTRIBUTES).filter(key => key in packs[name].format.style).map(key => {
    const [title, values] = RF_ATTRIBUTES[key], own = packs[name].format.style[key];
    return { name: `format.${name}.${key}`, group: 'Languages', sub: 'Format: ' + packs[name].name, kind: 'choice', title, default: '',
      hint: `${packs[name].name}: ${key}`, options: () => [['', `As the language says (${values.find(v => v[0] === own)?.[1] ?? own})`], ...values] };
  }));

// The settings of a theme set (docs/plans/executed/PLAN-theme-sets.md, 3.2): the look. Until theme sets exist they are in
// settings.json as any other, but the settings window already marks them as the theme set's.
const THEME_SET_NAMES = new Set(['themeLight', 'themeDark', 'editorThemeLight', 'editorThemeDark', 'previewThemeLight',
  'previewThemeDark', 'sneakTheme', 'highlightColour', 'highlightIntensity', 'previewHighlightColour', 'previewHighlightIntensity',
  'inlineCodeIntensity', 'indentGuideColour', 'indentGuideIntensity', 'indentGuideCursorColour', 'indentGuideCursorIntensity',
  'columnGuideColour', 'columnGuideIntensity', 'helperLineIntensity', 'tabStopIntensity', 'sortLineIntensity', 'csvStripeColour', 'csvStripeIntensity']);

function settingDefs() {
  // In the order of the groups (a stable sort keeps the rows' own order within a group).
  const rank = r => SETTING_GROUPS.indexOf(r.group);
  const rows = [...SETTING_ROWS, ...openInRows(), ...formatRows()].sort((a, b) => rank(a) - rank(b));
  return rows.map(r => {
    const action = appActions.get(r.name) ?? appActions.get(r.name + '.toggle') ?? appActions.get(r.name + '.set');
    return {
      name: r.name, group: r.group, sub: r.sub ?? null, kind: r.kind, default: r.default,
      title: r.title ?? action?.title ?? r.name, hint: r.hint ?? action?.hint ?? '',
      hintOff: r.hintOff ?? null,   // a toggle whose hint says what happens: hint when on, hintOff when off
      hints: r.hints ?? null,   // a choice whose hint says what happens: one per value
      note: r.note ?? null,     // a line above the row: what the rows from there on are for
      live: !!r.live,           // its value is how things are now, from the host, not settings.json (settings.js)
      options: r.options?.() ?? (r.kind === 'size' ? [[0, `Default (${r.base()})`], ...FONT_SIZES.map(pt => [pt, pt + ' pt'])] : null),
      monoFirst: r.name === 'editorFont',
      range: r.range ?? null, unit: r.unit ?? '', buttons: r.buttons ?? null,
      none: r.none ?? null, more: r.more ?? null,   // a project row: what 0 is, choices before the projects
      keywords: r.keywords ?? '',   // more words the settings window's search finds the row by
      showWhen: r.showWhen ?? null,   // { name, value }: the row only shown while that setting has that value (or one of them)
      layer: LAYOUT.has(r.name) ? 'window' : THEME_SET_NAMES.has(r.name) ? 'set' : 'global',   // executed/PLAN-settings-layers.md
    };
  });
}

// ---------- Bookmarks (bookmarks.js) ----------
const bookmarkNumbers = Array.from({ length: 9 }, (_, i) => [i + 1]);
// preview: in the preview too, at its cursor (plan 31). bookmarks.js comes with the editor library: loaded for it.
const withBookmarks = run => (params, ctx) => loadEditor().then(() => run(params, ctx));
appAction('bookmarkStore', { title: 'Store bookmark', hint: 'At the cursor; moves it there when it is elsewhere', group: 'bookmarks',
  preview: true, variants: bookmarkNumbers, run: withBookmarks(([n], { pane, preview }) => storeBookmark(pane, n, preview)) });
appAction('bookmarkToggle', { title: 'Toggle bookmark', hint: 'On the cursor line: removed; else stored at the cursor', group: 'bookmarks',
  preview: true, variants: bookmarkNumbers, run: withBookmarks(([n], { pane, preview }) => toggleBookmark(pane, n, preview)) });
appAction('bookmarkClear', { title: 'Clear bookmark', hint: 'Wherever it is in this file', group: 'bookmarks',
  preview: true, variants: bookmarkNumbers, run: withBookmarks(([n], { pane }) => clearBookmark(pane, n)) });
appAction('bookmarkGo', { title: 'Go to bookmark', hint: 'Line and column; with Shift: select to it (not in the preview)', group: 'bookmarks',
  preview: true, move: true, variants: bookmarkNumbers, run: withBookmarks(([n], { pane, extend, preview }) => goToBookmark(pane, n, extend, preview)) });
appAction('bookmarkToggleFree', { title: 'Toggle unnumbered bookmark', hint: 'On the cursor line (also a click in the bookmark gutter)', group: 'bookmarks',
  preview: true, run: withBookmarks((_, { pane, preview }) => toggleFreeBookmark(pane, undefined, undefined, preview)) });
appAction('bookmarkNext', { title: 'Bookmark', hint: 'Numbered or not; with Shift: select to it (not in the preview)', group: 'bookmarks', preview: true, move: true,
  variants: [[1], [-1]], variantTitles: { 1: 'Next bookmark', '-1': 'Previous bookmark' }, run: withBookmarks(([dir], { pane, extend, preview }) => nextBookmark(pane, dir, extend, preview)) });
// Next / previous block (blocks.js, docs/plans/executed/PLAN-block-jump.md): in the editor, and in the preview at its cursor.
appAction('block.next', { title: 'Block', hint: 'The next / previous block at the level of the cursor: its indentation, in markdown its heading; with Shift: select to it (not in the preview)',
  group: 'edit', preview: true, move: true, variants: [[1], [-1]], variantTitles: { 1: 'Next block', '-1': 'Previous block' },
  run: ([dir], { pane, extend, preview }) => goBlock(pane, +dir, extend, preview) });
appAction('outline.next', { title: 'Outline entry', hint: 'The next / previous entry of the outline (heading, procedure, ...), also when the outline is not shown; with Shift: select to it (not in the preview)',
  group: 'edit', preview: true, move: true, variants: [[1], [-1]], variantTitles: { 1: 'Next outline entry', '-1': 'Previous outline entry' },
  run: ([dir], { pane, extend, preview }) => goOutlineEntry(pane, +dir, extend, preview) });
// Occurrences (occurrences.js, docs/plans/executed/PLAN-show-occurrences.md): marked everywhere, the cursor stays.
appAction('occurrences.show', { title: 'Show all occurrences', hint: 'Of the selection (the first one, or a block\'s first line), else of the word at the cursor: marked everywhere in the editor and the preview, the cursor stays',
  group: 'edit', run: (_, ctx) => showOccurrencesOfSelection(ctx) });
appAction('occurrences.field', { title: 'Occurrences field', hint: 'The Occurrences bar opened (whatever its setting) and its field focused, its text selected to type over',
  group: 'edit', run: () => { const pane = panes[state.activePane]; if (!pane.active) return; pane.occClosed = false; openOccBar(pane); pane.occ.input.focus(); pane.occ.input.select(); } });
appAction('occurrences.clear', { title: 'Clear occurrences', hint: 'The occurrences no longer marked (the bar\'s field emptied)', group: 'edit',
  run: () => clearOccurrences(panes[state.activePane]) });
appAction('occurrences.bar', { title: 'Show / close the Occurrences bar', hint: 'For now; the setting (Find > Show the Occurrences bar) stays as it is', group: 'edit',
  run: () => { const pane = panes[state.activePane]; if (occBarOpen(pane)) closeOccBar(pane); else { pane.occClosed = false; openOccBar(pane); pane.occ.input.focus(); } } });
// Highlights (highlights.js, docs/plans/executed/PLAN-highlights.md): in the editor and in the preview, the pane in use.
const hlPane = () => panes[state.activePane];
appAction('highlight.toggle', { title: 'Highlight', hint: 'The selection gets a highlight; nothing selected, the cursor in a highlight: that one removed', group: 'highlights',
  run: () => highlightToggle(hlPane()) });
appAction('highlight.fromSelection', { title: 'Selection to highlight', hint: 'The selection becomes a highlight (never removes one)', group: 'highlights',
  run: () => highlightFromSelection(hlPane()) });
appAction('highlight.note', { title: 'Highlight note', hint: 'Write or change the note of the highlight at the cursor; not in one: the selection or the word there gets a highlight with the note (once it is written)', group: 'highlights',
  run: () => highlightNote(hlPane()) });
appAction('highlight.remove', { title: 'Remove highlight', hint: 'The highlight at the cursor, or every one in the selection (one with a note asks first)', group: 'highlights',
  run: () => highlightRemove(hlPane()) });
appAction('highlight.clear', { title: 'Remove all highlights in this file', hint: 'Asks first', group: 'highlights',
  run: () => highlightClear(hlPane()) });
appAction('highlight.keep', { title: 'Keep the adjusted highlight', hint: 'A highlight whose text changed outside LexPen (dotted): confirmed as it is now', group: 'highlights',
  run: () => highlightKeep(hlPane()) });
appAction('highlight.next', { title: 'Highlight', hint: 'The next / previous highlight, selected (in a preview: scrolled to)', group: 'highlights',
  variants: [[1], [-1]], variantTitles: { 1: 'Next highlight', '-1': 'Previous highlight' }, run: ([dir = 1]) => goHighlight(hlPane(), +dir) });
appAction('highlight.list', { title: 'Highlights window', hint: 'A window with the highlights and their notes, to search and go to', group: 'highlights',
  // On the ribbon as a drop-down (ribbon.js): the document's highlights, a click going there (highlights.js).
  dropDown: async () => { const items = await highlightItems(); return items.length ? items : [{ label: '(no highlights)', enabled: false }]; },
  run: () => openToolPane('hls', 'openHighlights') });   // its window, or docked (app.js)
appAction('highlight.moveAll', { title: 'Move all highlights to where the setting says', hint: 'Files > Highlights: into LexPen\'s store, or next to their files (.lph)', group: 'highlights',
  run: async () => { const n = await host('highlightsMoveAll', { beside: setting('highlightsStore') === 'beside' }); toast(`The highlights of ${n} file${n === 1 ? '' : 's'} moved.`, true); } });
appAction('bookmarkList', { title: 'Bookmarks of this file', hint: 'A list to choose from', group: 'bookmarks',
  // On the ribbon as a drop-down (ribbon.js; the previewer's Preview tab): the document's bookmarks, a click going there.
  dropDown: () => loadEditor().then(async () => { const items = await bookmarkGoItems(); return items.length ? items : [{ label: '(no bookmarks)', enabled: false }]; }),
  preview: true, run: withBookmarks((_, { pane, preview }) => showBookmarkList(pane, preview)) });

// ---------- The gutter (gutter.js): View > Gutter ----------
appAction('lineEnd.set', { title: 'Line ends', hint: "The file's line ends, written at the next save (also a click on CRLF / LF in the bottom bar)", group: 'edit',
  variants: [['crlf'], ['lf'], ['cr']], variantTitles: { crlf: 'Line ends: CRLF (Windows)', lf: 'Line ends: LF (Unix, macOS)', cr: 'Line ends: CR (old Mac)' },
  checked: ([kind]) => !!activeDoc() && activeDoc().eol === EOLS[kind] && !activeDoc().mixed, run: ([kind]) => setLineEnd(activeDoc(), EOLS[kind]) });
appAction('lineNumbers.set', { title: 'Line numbers', hint: 'None, every 10 (a dash at 5, a dot on the others) or every line', group: 'view',
  variants: [['none'], ['tens'], ['all']], variantTitles: { none: 'Line numbers: none', tens: 'Line numbers: every 10', all: 'Line numbers: every line' },
  checked: ([kind]) => setting('lineNumbers') === kind, run: ([kind]) => setSetting('lineNumbers', kind) });
appAction('lineNumberCount.set', { title: 'Line number count', hint: 'Absolute, or relative to the cursor line (that line shows its own number)', group: 'view',
  variants: [['absolute'], ['relative']], variantTitles: { absolute: 'Line numbers: absolute', relative: 'Line numbers: relative to the cursor' },
  checked: ([kind]) => setting('lineNumberCount') === kind, run: ([kind]) => setSetting('lineNumberCount', kind) });
toggleAction('gutterColumn', { title: 'Gutter', hint: 'Show or hide this column left of the text', group: 'view',
  variants: [['bookmarks'], ['changes'], ['git'], ['folds'], ['highlights'], ['occurrences']],
  variantTitles: { bookmarks: 'Bookmark gutter', highlights: 'Highlights (a strip at the edge)', occurrences: 'Occurrences (their line numbers)', changes: 'Change markers (not saved)',
    git: 'Git markers (since the last commit)', folds: 'Fold markers' } },
  ([name]) => setting('gutter.' + name) !== false,
  ([name]) => setSetting('gutter.' + name, setting('gutter.' + name) === false), ['show', 'hide']);   // applySettings sets up the editors   // applySettings sets up the editors
