import asyncio
from playwright.async_api import async_playwright
CM = "[...document.querySelectorAll('.CodeMirror')].find(e => e.offsetParent).CodeMirror"
async def main():
    async with async_playwright() as p:
        b = await p.chromium.connect_over_cdp('http://127.0.0.1:9334')
        page = [pg for c in b.contexts for pg in c.pages if 'index.html' in pg.url][0]
        # 1. readEol vs the old loop
        r = await page.evaluate(r"""() => {
          const old = text => { let crlf = 0, lf = 0, cr = 0;
            for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i);
              if (c === 13) { if (text.charCodeAt(i + 1) === 10) { crlf++; i++; } else cr++; } else if (c === 10) lf++; }
            return [crlf, lf, cr]; };
          const cases = ['', 'abc', 'a\r\nb\nc\rd', '\r\r\n', '\n\r', 'x\r', '\r\n\r\n\n', '\r\r\r', '\n\n\r\n', 'a\r\n\rb\n\r\nc'];
          for (let k = 0; k < 300; k++) { let s = ''; for (let j = 0; j < 40; j++) s += ['a', '\r', '\n', '\r\n'][Math.floor(Math.random() * 4)]; cases.push(s); }
          const bad = [];
          for (const t of cases) {
            const d1 = {}, d2 = {}; readEol(d1, t);
            const [crlf, lf, cr] = old(t);
            const kinds = [['\r\n', crlf], ['\n', lf], ['\r', cr]].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
            const eol = kinds.length ? kinds[0][0] : newFileEol(), mixed = kinds.length > 1;
            if (d1.eol !== eol || d1.mixed !== mixed) bad.push(JSON.stringify(t));
          }
          return [cases.length, bad];
        }""")
        print('readEol cases, mismatches:', r)
        # 2. change markers on the large tab
        await page.evaluate("(async () => { const p = panes[state.activePane]; await activate(p, p.tabs.find(t => (t.doc.path || '').endsWith('1309.json'))); })()")
        await page.wait_for_timeout(500)
        marks = f"() => {CM}.getWrapperElement().querySelectorAll('.mm-mark-added, .mm-mark-changed, .mm-mark-removed').length"
        print('markers at open:', await page.evaluate(marks), 'hunks:', await page.evaluate("panes[state.activePane].changeHunks.length"))
        await page.evaluate(f"() => {{ const cm = {CM}; cm.replaceRange('EDIT ', {{line: 0, ch: 0}}); }}")
        await page.wait_for_timeout(1200)
        print('markers after an edit:', await page.evaluate(marks), 'hunks:', await page.evaluate("panes[state.activePane].changeHunks.length"))
        await page.evaluate(f"() => {CM}.undo()")
        await page.wait_for_timeout(1200)
        print('markers after undo:', await page.evaluate(marks), 'hunks:', await page.evaluate("panes[state.activePane].changeHunks.length"), 'dirty:', await page.evaluate("activeDoc().dirty"))
        # 3. switch to small and back: gutter, line numbers, mode
        info = f"() => {{ const cm = {CM}; return [cm.getOption('mode')?.name ?? cm.getOption('mode'), cm.getOption('gutters').join(','), cm.getWrapperElement().querySelectorAll('.CodeMirror-linenumber').length > 0, cm.getWrapperElement().querySelectorAll('.cm-string, .cm-property, .cm-header, .cm-number').length > 0, cm.lineCount()]; }}"
        for name in ['small.md', '1309.json']:
            await page.evaluate(f"(async () => {{ const p = panes[state.activePane]; await activate(p, p.tabs.find(t => (t.doc.path || '').endsWith('{name}'))); }})()")
            await page.wait_for_timeout(600)
            print(name, await page.evaluate(info))
        await page.screenshot(path='shot.png')
asyncio.run(main())
