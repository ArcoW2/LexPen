import asyncio, sys
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.connect_over_cdp('http://127.0.0.1:9334')
        page = [pg for c in b.contexts for pg in c.pages if 'index.html' in pg.url][0]
        page.on('pageerror', lambda e: print('pageerror:', e))
        await page.evaluate("gaps.splice(0)")
        q = """() => { const pane = panes[state.activePane], cm = pane.cm, i = cm.getScrollInfo(), L = pane.active.doc.large, top = cm.lineAtHeight(i.top, 'local');
           return { first: L.first, count: L.count, more: L.more, lines: L.lines, topFile: L.first + top + 1, busy: !!L.busy }; }"""
        for k in range(40):
            before = await page.evaluate("""() => { const pane = panes[state.activePane], cm = pane.cm, L = pane.active.doc.large;
               cm.scrollTo(null, cm.heightAtLine(Math.max(0, L.count - 60), 'local')); return L.first + cm.lineAtHeight(cm.getScrollInfo().top, 'local') + 1; }""")
            await page.wait_for_timeout(1500)
            s = await page.evaluate(q)
            print('asked top', before, '->', s)
            if not s['more']: break
        for k in range(40):
            before = await page.evaluate("""() => { const pane = panes[state.activePane], cm = pane.cm, L = pane.active.doc.large;
               cm.scrollTo(null, cm.heightAtLine(40, 'local')); return L.first + cm.lineAtHeight(cm.getScrollInfo().top, 'local') + 1; }""")
            await page.wait_for_timeout(1500)
            s = await page.evaluate(q)
            print('up: asked top', before, '->', s)
            if s['first'] == 0: break
        print('gaps', await page.evaluate("gaps.splice(0)"))
asyncio.run(main())
