# Performance: Maxa World vs Bot Crossing

The brief: *tests pass and performance does not drop.* Measured with `tools/bench.py`, which
pins the quality preset (`balanced`), switches the auto-quality governor off, fixes the sky at
noon on the sakura world and samples the engine's own FPS counter for 15 s after a 6 s
warm-up. The two builds run one after the other, alternating order every round, so neither
always gets the cooler chip.

Machine: the author's laptop, headless Chrome on **Intel UHD Graphics (integrated)** — the
slowest GPU in it, which is the honest place to look for a regression. Same real thread
list for both builds (15 Claude Code sessions in one repo).

| Build | Median FPS (6 rounds) | Per round | Triangles | Draw calls |
| --- | --- | --- | --- | --- |
| **Maxa World** | **34.0** | 42.5, 33.8, 33.9, 34.1, 34.0, 33.5 | **1,182,989** | **108** |
| Bot Crossing (upstream `9f7dc65`) | 34.0 | 34.6, 34.0, 33.8, 34.1, 34.5, 32.7 | 1,374,561 | 113 |

The first round of the first build always runs on a cold chip and reads high; the median is
what to compare. **Same frame rate, 14% fewer triangles, fewer draw calls.**

## What it took

The first honest measurement had Maxa World 13% *slower* (29.7 vs 34.2). Ablation — switching
each part of the scene off in one session — showed where the time went, and each fix kept the
look:

| Change | Why it was slow | Effect |
| --- | --- | --- |
| Sky dome drawn **last, depth-tested** (`sky.js`) | It was drawn first with no depth test, so the painted clouds and peak were shaded under every pixel of ground too | biggest single win |
| Cherry trees: 5-sided open branches, 10–12 canopy blobs of 20 faces (`sakura-flora.js`) | Hundreds of trees, every triangle paid twice with shadows | −160k triangles |
| Lambert instead of PBR for the anime world's flora (`planet.js`) | Leaves and grass have no use for specular; this is most of the screen | cheaper fragments |
| Grass, flowers and lilies cast no shadows (`noShadow` in the scatter recipe) | 166k triangles of grass went through the shadow pass for invisible shadows | −~200k shadow triangles |
| Far cloud banks and ridges use 3 noise octaves, not 5 | Evaluated a dozen times per sky pixel | cheaper sky |
| `scatterScale: 0.85` on the sakura world | Bigger trees read as lush with fewer of them | fewer instances |

Re-run it yourself:

```bash
npm run dev                                        # Maxa World on :5274
git worktree add ../upstream 9f7dc65 && cd ../upstream && npm i && npx vite --port 5275
python tools/bench.py http://localhost:5274/ http://localhost:5275/ --rounds 6
```
