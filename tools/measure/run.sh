#!/bin/sh
# start the test copy on port 9334 with its own data folder, open small.md, then measure
S=${MEASURE_DIR:?set MEASURE_DIR to a work folder holding app/ (a Release build), data/ and work/small.md}
W=$(cygpath -w "$S")
rm -rf "$S/data/State"
WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9334 LEXPEN_DATA="$W\data" "$S/app/LexPen.exe" &
cat > "$S/opensmall.py" <<'PY'
import asyncio, sys, urllib.request
from playwright.async_api import async_playwright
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
        await page.wait_for_function("typeof openFile === 'function' && typeof panes !== 'undefined'")
        await page.wait_for_timeout(1500)
        await page.evaluate("p => openFile(p)", sys.argv[1])
        await page.evaluate("setWrap(true)")
        await page.wait_for_timeout(1500)
asyncio.run(main())
PY
python "$S/opensmall.py" "$W\work\small.md"
python "$S/measure.py" 9334 'D:\captures\bankcapturelogprod\20261208-1309.json' small.md
