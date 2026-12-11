import asyncio, sys, time
from playwright.async_api import async_playwright
P = sys.argv[1]
CM = "[...document.querySelectorAll('.CodeMirror')].find(e => e.offsetParent).CodeMirror"
async def main():
    async with async_playwright() as p:
        b = await p.chromium.connect_over_cdp('http://127.0.0.1:9334')
        page = [pg for c in b.contexts for pg in c.pages if 'index.html' in pg.url][0]
        await page.evaluate("p => openFile(p)", P); await page.wait_for_timeout(1500)
        await page.evaluate(r"""() => { window.__reads = 0; if (!window.__h) { window.__h = host; host = (op, a) => { if (op === 'read') { window.__reads++; (window.__log ||= []).push(Math.round(performance.now()) + ' ' + new Error().stack.split('\n').slice(2, 5).map(l => l.trim()).join(' < ')); } return window.__h(op, a); }; } }""")
        for i in range(3):
            await page.evaluate(f"() => {CM}.replaceRange('x', {{line: 0, ch: 0}})")
            await page.keyboard.press('Control+s'); await page.wait_for_timeout(2000)
        print('reads after 3 saves:', await page.evaluate("window.__reads"), 'dirty:', await page.evaluate("activeDoc().dirty"))
        # another program writes right after a save
        await page.evaluate(f"() => {CM}.replaceRange('y', {{line: 0, ch: 0}})")
        await page.keyboard.press('Control+s'); await page.wait_for_timeout(1500); t0 = time.time()
        print('before append:', await page.evaluate('window.__log || []'))
        await page.evaluate('() => { window.__log = []; window.__t = Math.round(performance.now()); }')
        with open(P, 'ab') as f: f.write(b'\nEXTERNAL\n')
        await page.wait_for_timeout(2500)
        last = await page.evaluate(f"() => {{ const cm = {CM}; return cm.getLine(cm.lastLine() - 1).slice(0, 20) + '|' + cm.getLine(cm.lastLine()); }}")
        print('log:', await page.evaluate('[window.__t, ...window.__log]')); print('reads after external write:', await page.evaluate("window.__reads"), 'editor end:', repr(last))
asyncio.run(main())

