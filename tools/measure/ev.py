import asyncio, sys
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.connect_over_cdp('http://127.0.0.1:9334')
        page = [pg for c in b.contexts for pg in c.pages if 'index.html' in pg.url][0]
        r = await page.evaluate("""async p => { const got = [], orig = events.readProgress, t0 = performance.now();
          events.readProgress = m => { got.push(m.percent + '@' + Math.round(performance.now() - t0)); orig(m); };
          await host('read', { path: p }); events.readProgress = orig; return got.join(' '); }""", sys.argv[1] + 'mid.json')
        print('percent@ms:', r)
asyncio.run(main())
