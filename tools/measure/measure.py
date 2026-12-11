"""Plan 51 step 1: where opening a large file and switching to its tab block the page.
python measure.py <port> <big file> <small file name>"""
import sys, asyncio, json, collections
from playwright.async_api import async_playwright

PORT, BIG, SMALL = sys.argv[1], sys.argv[2], sys.argv[3]

HEARTBEAT = """(() => {
  window.__gaps = []; let last = performance.now();
  clearInterval(window.__hb);
  window.__hb = setInterval(() => { const now = performance.now(); if (now - last > 50) window.__gaps.push([Math.round(last), Math.round(now - last)]); last = now; }, 10);
})()"""

async def phase(page, cdp, name, js, settle_ms=4000):
    await page.evaluate("window.__gaps = []")
    await cdp.send('Profiler.enable')
    await cdp.send('Profiler.setSamplingInterval', {'interval': 200})
    await cdp.send('Profiler.start')
    t = await page.evaluate("async () => { const t0 = performance.now(); await (" + js + "); return [t0, performance.now() - t0]; }")
    await page.wait_for_timeout(settle_ms)
    prof = (await cdp.send('Profiler.stop'))['profile']
    gaps = await page.evaluate("window.__gaps")
    print(f"\n== {name}: the call took {t[1]:.0f} ms; main thread blocked (gaps > 50 ms): "
          f"{len(gaps)} gaps, longest {max([g[1] for g in gaps] or [0])} ms, total {sum(g[1] for g in gaps)} ms")
    for g in gaps[:12]:
        print(f"   at +{g[0] - t[0]:.0f} ms: {g[1]} ms")
    # self time per function, from the samples
    nodes = {n['id']: n for n in prof['nodes']}
    dt = collections.Counter()
    for nid, d in zip(prof['samples'], prof['timeDeltas']):
        f = nodes[nid]['callFrame']
        key = f"{f['functionName'] or '(anon)'} {f['url'].rsplit('/', 1)[-1]}:{f['lineNumber'] + 1}"
        dt[key] += d / 1000
    total = sum(v for k, v in dt.items() if not k.startswith('(idle)') and not k.startswith('(program)'))
    print(f"   busy (profiled, without idle): {total:.0f} ms; top self time:")
    for k, v in dt.most_common(40):
        if k.startswith('(idle)'): continue
        print(f"   {v:7.0f} ms  {k}")

async def main():
    async with async_playwright() as p:
        b = await p.chromium.connect_over_cdp(f'http://127.0.0.1:{PORT}')
        page = [pg for c in b.contexts for pg in c.pages if 'index.html' in pg.url][0]
        cdp = await page.context.new_cdp_session(page)
        await page.evaluate(HEARTBEAT)
        big = json.dumps(BIG)
        await phase(page, cdp, 'host read only (no page work)', f"host('read', {{ path: {big} }})", 500)
        await phase(page, cdp, 'open the large file', f"openFile({big})", 6000)
        find = lambda end: f"(async () => {{ const p = panes[state.activePane]; await activate(p, p.tabs.find(t => (t.doc.path || '').endsWith({json.dumps(end)}))); }})()"
        await phase(page, cdp, 'switch to the small tab', find(SMALL), 3000)
        await phase(page, cdp, 'switch back to the large tab', find(BIG.rsplit('\\', 1)[-1]), 6000)
        await phase(page, cdp, 'switch to the small tab again', find(SMALL), 3000)
        await phase(page, cdp, 'switch back to the large tab again', find(BIG.rsplit('\\', 1)[-1]), 6000)

asyncio.run(main())
