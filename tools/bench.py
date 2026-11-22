"""Frame-rate benchmark: Maxa World against the Bot Crossing it was forked from.

Every run pins what the engine would otherwise change under you — the quality preset, the
auto-quality governor, the clock-driven sky — so two builds are compared on the same scene,
the same camera and the same noon light. Each page is measured on its own, one after the
other, so they never fight over the GPU.

    pip install playwright            # once; uses the Chrome you already have
    npm run dev                       # Maxa World on :5274
    PORT=5275 npx vite                # upstream checkout on :5275 (optional)
    python tools/bench.py http://localhost:5274/ http://localhost:5275/ --rounds 4

A laptop's clocks wander a lot between runs — one pass of the same build can read 34 FPS and
the next 43 — so builds are measured in alternating rounds (A, B, A, B, …) and each URL's
result is the median over its rounds. Prints one JSON line per round, then a summary line
per URL: median FPS across rounds, plus triangles and draw calls.
"""
import json
import statistics
import sys
import time

from playwright.sync_api import sync_playwright

WARMUP_S = 6
SAMPLE_S = 15
PLANET = 'sakura'

PIN = f"""() => {{
  const w = window.maxaWorld || window.botCrossing
  const s = w.settings
  if (s.applyPreset) s.applyPreset('balanced')
  s.set('autoQuality', false)
  s.set('clockTime', false)
  s.set('autoTime', false)
  s.set('timeOfDay', 0.5)
  s.set('planet', '{PLANET}')
  return true
}}"""

SAMPLE = """() => {
  const w = window.maxaWorld || window.botCrossing
  const info = w.engine.renderer.info.render
  return [w.engine.perf.fps, w.engine.perf.frameMs, info.triangles, info.calls]
}"""


def measure(page, url):
    page.goto(url)
    page.wait_for_function('window.maxaWorld || window.botCrossing', timeout=60000)
    page.evaluate(PIN)
    time.sleep(WARMUP_S)
    samples = []
    end = time.time() + SAMPLE_S
    while time.time() < end:
        time.sleep(0.25)
        samples.append(page.evaluate(SAMPLE))
    fps = sorted(s[0] for s in samples if s[0] > 0)
    gpu = page.evaluate("""() => { const c = document.createElement('canvas').getContext('webgl2');
      const e = c.getExtension('WEBGL_debug_renderer_info'); return e ? c.getParameter(e.UNMASKED_RENDERER_WEBGL) : '?' }""")
    return {
        'url': url,
        'gpu': gpu,
        'fps_median': round(statistics.median(fps), 1) if fps else 0,
        'fps_p5': round(fps[max(0, len(fps) // 20)], 1) if fps else 0,
        'frame_ms_median': round(statistics.median(s[1] for s in samples), 2),
        'triangles': int(statistics.median(s[2] for s in samples)),
        'draw_calls': int(statistics.median(s[3] for s in samples)),
    }


def main(urls, rounds):
    results = {url: [] for url in urls}
    with sync_playwright() as p:
        for r in range(rounds):
            # Alternate the order every round, so neither build always runs on a warmer chip.
            for url in (urls if r % 2 == 0 else list(reversed(urls))):
                browser = p.chromium.launch(channel='chrome', headless=True,
                                            args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'])
                page = browser.new_page(viewport={'width': 1600, 'height': 900})
                page.add_init_script("for (const k of ['botcrossing.seen-help', 'maxaworld.seen-help']) localStorage.setItem(k, '1')")
                res = measure(page, url)
                res['round'] = r + 1
                results[url].append(res)
                print(json.dumps(res), flush=True)
                browser.close()
    # With two builds, the fair comparison is round by round: each pair ran back to back on
    # the same chip, so the median of their ratios cancels whatever the laptop's clocks did.
    if len(urls) == 2:
        a, b = (results[u] for u in urls)
        ratios = [x['fps_median'] / y['fps_median'] for x, y in zip(a, b) if y['fps_median']]
        print(json.dumps({'paired_ratio': round(statistics.median(ratios), 3), 'by_round': [round(r, 3) for r in ratios]}), flush=True)
    for url, runs in results.items():
        print(json.dumps({
            'summary': url,
            'rounds': len(runs),
            'fps_median': round(statistics.median(x['fps_median'] for x in runs), 1),
            'fps_by_round': [x['fps_median'] for x in runs],
            'triangles': runs[0]['triangles'],
            'draw_calls': runs[0]['draw_calls'],
        }), flush=True)


if __name__ == '__main__':
    args = sys.argv[1:]
    rounds = 1
    if '--rounds' in args:
        i = args.index('--rounds')
        rounds = int(args[i + 1])
        del args[i:i + 2]
    main(args or ['http://localhost:5274/'], rounds)
