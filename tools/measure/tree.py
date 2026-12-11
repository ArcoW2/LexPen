"""Profile one action and print the call tree (inclusive ms >= limit). python tree.py <js> [limit] [settle]"""
import sys, asyncio, collections
from playwright.async_api import async_playwright
JS, LIM, SETTLE = sys.argv[1], float(sys.argv[2]) if len(sys.argv) > 2 else 8, int(sys.argv[3]) if len(sys.argv) > 3 else 4000
async def main():
    async with async_playwright() as p:
        b = await p.chromium.connect_over_cdp('http://127.0.0.1:9334')
        page = [pg for c in b.contexts for pg in c.pages if 'index.html' in pg.url][0]
        cdp = await page.context.new_cdp_session(page)
        await page.evaluate("""(() => { window.__gaps = []; let last = performance.now(); clearInterval(window.__hb);
          window.__hb = setInterval(() => { const now = performance.now(); if (now - last > 50) window.__gaps.push(Math.round(now - last)); last = now; }, 10); })()""")
        await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', {'interval': 100}); await cdp.send('Profiler.start')
        await page.evaluate("async () => { await (" + JS + "); }")
        await page.wait_for_timeout(SETTLE)
        prof = (await cdp.send('Profiler.stop'))['profile']
        print('gaps > 50 ms:', await page.evaluate("window.__gaps"))
        nodes = {n['id']: n for n in prof['nodes']}
        self_t = collections.Counter()
        for nid, d in zip(prof['samples'], prof['timeDeltas']): self_t[nid] += d / 1000
        incl = {}
        def tot(n):
            if n['id'] in incl: return incl[n['id']]
            t = self_t[n['id']] + sum(tot(nodes[c]) for c in n.get('children', []))
            incl[n['id']] = t; return t
        root = prof['nodes'][0]; tot(root)
        def show(n, depth):
            for c in sorted((nodes[c] for c in n.get('children', [])), key=lambda x: -incl[x['id']]):
                if incl[c['id']] < LIM: continue
                f = c['callFrame']; name = f['functionName'] or '(anon)'
                if name == '(idle)': continue
                print(f"{'  ' * depth}{incl[c['id']]:6.0f} {self_t[c['id']]:5.0f}  {name} {f['url'].rsplit('/', 1)[-1]}:{f['lineNumber'] + 1}")
                show(c, depth + 1)
        show(root, 0)
asyncio.run(main())
