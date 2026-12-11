"""Trace one action; print the longest main-thread task's child events by total time. python trace.py <js>"""
import sys, asyncio, json, collections
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.connect_over_cdp('http://127.0.0.1:9334')
        page = [pg for c in b.contexts for pg in c.pages if 'index.html' in pg.url][0]
        cdp = await page.context.new_cdp_session(page)
        events = []
        cdp.on('Tracing.dataCollected', lambda e: events.extend(e['value']))
        done = asyncio.get_event_loop().create_future()
        cdp.on('Tracing.tracingComplete', lambda e: done.set_result(1))
        await cdp.send('Tracing.start', {'categories': 'devtools.timeline,v8,disabled-by-default-devtools.timeline', 'transferMode': 'ReportEvents'})
        await page.evaluate("async () => { await (" + sys.argv[1] + "); }")
        await page.wait_for_timeout(5000)
        await cdp.send('Tracing.end'); await done
        X = [e for e in events if e.get('ph') == 'X' and 'dur' in e]
        tasks = sorted([e for e in X if e['name'] in ('RunTask', 'ThreadControllerImpl::RunTask')], key=lambda e: -e['dur'])
        for t in tasks[:3]:
            print(f"task {t['dur']/1000:.0f} ms (pid {t['pid']} tid {t['tid']})")
            inside = [e for e in X if e['tid'] == t['tid'] and e['pid'] == t['pid'] and e['ts'] >= t['ts'] and e['ts'] + e['dur'] <= t['ts'] + t['dur'] and e is not t]
            agg = collections.Counter(); cnt = collections.Counter()
            for e in inside:
                k = e['name'] + (' ' + e['args'].get('data', {}).get('functionName', '') if e['name'] == 'FunctionCall' else '')
                agg[k] += e['dur'] / 1000; cnt[k] += 1
            for k, v in agg.most_common(25): print(f"   {v:7.1f} ms  x{cnt[k]:<5} {k}")
asyncio.run(main())
