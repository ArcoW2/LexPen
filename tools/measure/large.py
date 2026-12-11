import asyncio, sys, json, urllib.request
from playwright.async_api import async_playwright
BIG = sys.argv[1]
async def main():
    while True:
        try: urllib.request.urlopen('http://127.0.0.1:9334/json', timeout=0.5); break
        except Exception: await asyncio.sleep(0.2)
    async with async_playwright() as p:
        b = await p.chromium.connect_over_cdp('http://127.0.0.1:9334')
        while True:
            pages = [pg for c in b.contexts for pg in c.pages if 'index.html' in pg.url]
            if pages: break
            await asyncio.sleep(0.2)
        page = pages[0]
        page.on('console', lambda m: print('console:', m.text) if m.type in ('error','warning') else None)
        page.on('pageerror', lambda e: print('pageerror:', e))
        await page.wait_for_function("typeof openFile === 'function' && typeof panes !== 'undefined'")
        await page.wait_for_timeout(1000)
        # heartbeat: gaps over 50 ms
        await page.evaluate("""() => { window.gaps = []; let last = performance.now();
          window.hb = setInterval(() => { const now = performance.now(); if (now - last > 60) gaps.push(Math.round(now - last)); last = now; }, 10); }""")
        t = await page.evaluate("async p => { const t = performance.now(); await openFile(p); return performance.now() - t; }", BIG)
        print('open ms', round(t))
        state = """() => { const pane = panes[state.activePane], cm = pane.cm, L = pane.active.doc.large;
           const info = cm.getScrollInfo(), top = cm.lineAtHeight(info.top, 'local');
           return { first: L.first, count: L.count, lines: L.lines, done: L.done, top, topText: cm.getLine(top).slice(0, 8),
             fileTop: L.first + top + 1, cursor: cm.getCursor().line + L.first + 1, cursorText: cm.getLine(cm.getCursor().line).slice(0,8),
             readOnly: cm.getOption('readOnly'), fln: cm.getOption('firstLineNumber'), mode: pane.active.mode, work: document.querySelector('.mm-st-work').textContent,
             status: document.querySelector('.mm-st-pos')?.textContent, dirty: pane.active.doc.dirty }; }"""
        print('after open', await page.evaluate(state))
        await page.wait_for_timeout(500)
        print('work', await page.evaluate("document.querySelector('.mm-st-work').hidden + ' ' + document.querySelector('.mm-st-work').textContent"))
        # scroll down through several windows by the wheel-like scrollTo
        for i in range(12):
            await page.evaluate("() => { const cm = panes[state.activePane].cm; cm.scrollTo(null, cm.getScrollInfo().top + 20000); }")
            await page.wait_for_timeout(150)
        s = await page.evaluate(state); print('after scrolling', s)
        assert s['topText'] == f"{s['fileTop']:08d}", 'top line text does not match its number'
        # wait for the index
        for i in range(100):
            if await page.evaluate("panes[state.activePane].active.doc.large.done"): break
            await page.wait_for_timeout(200)
        print('index done', await page.evaluate(state))
        # Ctrl+End
        await page.evaluate("() => panes[state.activePane].cm.focus()")
        await page.keyboard.press('Control+End'); await page.wait_for_timeout(800)
        s = await page.evaluate(state); print('ctrl+end', s)
        await page.keyboard.press('Control+Home'); await page.wait_for_timeout(800)
        s = await page.evaluate(state); print('ctrl+home', s)
        # go to line 1,234,567
        await page.evaluate("() => largeGoTo(panes[state.activePane], 1234566)"); await page.wait_for_timeout(500)
        s = await page.evaluate(state); print('goto 1234567', s)
        assert s['cursorText'] == '01234567'
        # the strip: show line 2,500,000 at the top
        await page.evaluate("() => largeShow(panes[state.activePane], 2499999)"); await page.wait_for_timeout(800)
        s = await page.evaluate(state); print('strip 2500000', s)
        # scroll up across a window edge
        for i in range(8):
            await page.evaluate("() => { const cm = panes[state.activePane].cm; cm.scrollTo(null, cm.getScrollInfo().top - 20000); }")
            await page.wait_for_timeout(150)
        s = await page.evaluate(state); print('after scrolling up', s)
        assert s['topText'] == f"{s['fileTop']:08d}"
        g = await page.evaluate("() => { const g = overviewGeometry(panes[state.activePane]); return { thumb: g.thumb, range: g.range, block: g.blockTop(), h: g.height }; }")
        print('strip', g)
        print('gaps over 60 ms', await page.evaluate("gaps"))
        await page.screenshot(path=sys.argv[2])
asyncio.run(main())
