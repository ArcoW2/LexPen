import asyncio, sys, urllib.request
from playwright.async_api import async_playwright
W = sys.argv[1]
REC = """(() => { window.__seen = []; clearInterval(window.__rec); window.__rec = setInterval(() => {
  const el = document.querySelector('.mm-st-work'), t = el.hidden ? '' : el.textContent;
  if (window.__seen[window.__seen.length - 1] !== t) window.__seen.push(t); }, 50); })()"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.connect_over_cdp('http://127.0.0.1:9334')
        page = [pg for c in b.contexts for pg in c.pages if 'index.html' in pg.url][0]
        await page.evaluate(REC)
        await page.evaluate("p => openFile(p)", W + r"\work\small.md")
        await page.wait_for_timeout(800)
        print('small open:', await page.evaluate("window.__seen"))
        await page.evaluate(REC)
        await page.evaluate("p => openFile(p)", W + r"\work\big.json")
        await page.wait_for_timeout(1500)
        print('big open:', await page.evaluate("window.__seen"))
        await page.evaluate(REC)
        await page.evaluate("() => { const cm = [...document.querySelectorAll('.CodeMirror')].find(e => e.offsetParent).CodeMirror; cm.replaceRange(' ', {line: 0, ch: 0}); }")
        await page.evaluate("saveActive ? saveActive() : null") if await page.evaluate("typeof saveActive === 'function'") else await page.keyboard.press('Control+s')
        await page.wait_for_timeout(2500)
        print('big save:', await page.evaluate("window.__seen"), 'dirty:', await page.evaluate("activeDoc().dirty"))
asyncio.run(main())
