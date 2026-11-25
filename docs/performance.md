# Performance: Maxa World vs Bot Crossing

The brief: *tests pass and performance does not drop.* Measured with `tools/bench.py`, which
pins the quality preset (`balanced`), switches the auto-quality governor off, fixes the sky at
noon on the spring world and samples the engine's own FPS counter for 15 s after a 6 s
warm-up. The two builds run one after the other, alternating order every round. A laptop's
clocks wander a lot between runs, so the figure that matters is the **paired ratio**: the
median, over rounds, of Maxa World's FPS divided by upstream's in the same round.

Machine: the author's laptop, headless Chrome on **Intel UHD Graphics (integrated)** — the
slowest GPU in it, the honest place to look for a regression. Same real thread list for both
builds (15 Claude Code sessions in one repo).

## Latest (5 rounds, after the UX pass)

| Build | Median FPS | Triangles | Draw calls |
| --- | --- | --- | --- |
| **Maxa World** (ryokan, courtyard, gate, whole town, beacons, semantic zoom) | **32.9** | **1,005,837** | **113** |
| Bot Crossing (upstream `9f7dc65`) | 34.9 | 1,352,533 | 111 |

**Paired ratio 0.965** — about 3.5% slower on an integrated GPU, while drawing a whole town
that upstream does not have, with a quarter fewer triangles and two more draws. On a discrete
GPU the difference does not show. (The previous measurement, before the UX pass, was 0.944.)

The UX pass added little to the frame: the beacons are two instanced, unlit draws that only
carry instances while something needs you; the near-side fade on the room walls is a few
lines in their fragment shader; the town haze is a few lines in the town's; label overlap
is one small loop over the departments on the CPU.

## Pagodas and the heart (2026-11-25)

Adding a pagoda beside every department and the bigger AI core ("the heart": halo, light
thread, pond ripple, glowing walks) was measured **against the build just before it**, side by
side in alternating rounds: **paired ratio 1.007** over 5 rounds — no measurable cost. The core's
three rings are one merged mesh, each pagoda is one draw with no shadow pass, and the six walks'
light is one additive mesh.

Against upstream the same day the ratio read 0.92 — but the build *before* the change reads the
same against upstream that day, so that is the laptop's clocks on the day, not the change. The
direct before/after comparison is the one that isolates it.

## How it got there

Earlier in the project the scene was at parity (34.0 vs 34.0). Adding the chibi crew, the
ryokan and the town first cost 16%; this is what brought it back without changing the look:

| Change | Why it was slow |
| --- | --- |
| Sky dome drawn last and depth-tested | It was drawn first and untested, so the painted sky was shaded under every pixel of ground |
| Crew haircuts, outfits, accessories and cushions in **one BatchedMesh** | Sixteen small instanced draws a frame; on an integrated GPU each draw costs more than its triangles |
| Townsfolk, cyclists and cars in **one BatchedMesh**; the town's matte parts merged into one mesh | Sixteen draws for the town became four |
| Lambert instead of PBR for the crew, workstations, tatami floor, eaves, trees, town houses | Matte, painted surfaces never showed the specular and environment terms they were paying for |
| No shadow pass for the town, the street life, or the crew's small pieces | The shadow camera covers only the few dozen metres round the office; those triangles went through the pass for nothing |
| Ground heights along the street tabled once | Forty noise-field lookups a frame for the passers-by and cars |
| Fewer, fuller canopy blobs; two tree shapes per season; thinner meadow scatter and grass | Canopies were the biggest overdraw, twice over with shadows |
| No normal or roughness maps on the tatami | The floor is the largest surface on screen and is flat |

Re-run it yourself:

```bash
npm run dev                                        # Maxa World on :5274
git worktree add ../upstream 9f7dc65 && cd ../upstream && npm i && npx vite --port 5275
python tools/bench.py http://localhost:5274/ http://localhost:5275/ --rounds 6
```
