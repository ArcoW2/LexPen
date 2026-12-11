import asyncio, sys
from playwright.async_api import async_playwright
REC = r"""(() => { window.__seen = []; clearInterval(window.__rec); window.__rec = setInterval(() => {
  const el = document.querySelector('.mm-st-work'), t = el.hidden ? '' : el.textContent;
  if (window.__seen[window.__seen.length - 1] !== t) window.__seen.push(t); }, 20); })()"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.connect_over_cdp('http://127.0.0.1:9334')
        page = [pg for c in b.contexts for pg in c.pages if 'index.html' in pg.url][0]
        for name in ['mid.json', 'huge.json']:
            await page.evaluate(REC)
            r = await page.evaluate("p => host('read', { path: p }).then(r => 'ok, ' + r.text.length + ' chars', e => 'error: ' + e.message)", sys.argv[1] + name)
            await page.wait_for_timeout(300)
            print(name, '->', r[:200]); print('   status bar:', await page.evaluate("window.__seen"))
        await page.evaluate("p => openFile(p).catch(e => toast(e.message))", sys.argv[1] + 'huge.json')
        await page.wait_for_timeout(500)
        print('toast:', await page.evaluate("document.querySelector('.mm-toast').textContent"))
        print('alive:', await page.evaluate("1 + 1"))
asyncio.run(main())
