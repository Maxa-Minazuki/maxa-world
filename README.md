# Maxa World

**A Japanese town in spring where every AI coding session on your machine is a little classmate at work.**

![Maxa World: a ryokan of department rooms round a courtyard with a glowing AI core, a gate and an avenue of torii, a ring street, a river and a town under a snow-capped peak](docs/screenshots/hero-day.png)

Each Claude Code, Codex, Cursor or Qwen Code session becomes a chibi character. They come
in through the house's gate, sit down on a cushion at a low desk in their department's
tatami room, and type while the session runs. When a session needs you, they look up and
think; when one fails, they cry; when one finishes, they cheer. Around the house there is a
whole town: a river, a shopping arcade, a shrine hill, Tokyo's towers on the horizon,
passers-by, cyclists and little cars. The sky follows Tokyo's clock.

▶ **[Watch the demo video](docs/maxa-world-demo.webm)** (1 min, recorded in `?demo` mode)

Maxa World is a fork of [Bot Crossing](https://github.com/Station-Sciences/bot-crossing) by
Jarren Rocks (MIT). It is not affiliated with or endorsed by that project.

## What changed from Bot Crossing

| Brief | What Maxa World does |
| --- | --- |
| Fork under its own name | Renamed throughout: *Maxa World*, with its own house, crew and world |
| Agents get their own faces | Original chibi characters: a round head with an anime face painted on, eight eye styles, six haircuts, four outfits (hoodie, blazer, yukata, sailor uniform) and accessories (headphones, cat ears, sakura clip, scarf, backpack). Every session is dealt its own combination and a name |
| The face changes with the agent's mood | Eight expressions that follow the session: focused while running, thinking while it waits on you, tears when it fails, a grin when it finishes, closed eyes asleep, and blinking in between |
| New environment | A ryokan: department rooms floored with tatami under an open roof, ringed round a courtyard with a koi pond and a floating **AI core**; a two-storey gate with an avenue of torii; a whole town round it (see below); four seasons; a painted anime sky with a snow-capped peak |
| Support for one new AI agent | **Qwen Code** adapter (`server/harnesses/qwen-code.mjs`), written against the file layout of `@qwen-code/qwen-code` 0.28, with 8 tests |
| Tests pass, performance does not drop | 213 tests, 0 failures on Windows (four upstream tests that failed on Windows are fixed). Frame rate within about 3.5% of upstream on an integrated GPU, with a quarter fewer triangles, while drawing a whole town ([measurements](docs/performance.md)) |

<table>
<tr>
<td><img src="docs/screenshots/courtyard.png" alt="The courtyard: a glowing AI core over a koi pond, red bridges, cherry trees and stone lanterns"></td>
<td><img src="docs/screenshots/office.png" alt="Chibi classmates sitting on cushions at low desks in a tatami room"></td>
</tr>
<tr>
<td><img src="docs/screenshots/stroll.png" alt="Walking the street at eye level under the shopping arcade's lanterns"></td>
<td><img src="docs/screenshots/avenue.png" alt="An avenue of red torii between two ponds, leading up to the house's gate"></td>
</tr>
<tr>
<td><img src="docs/screenshots/night.png" alt="The town at night: lit windows, lanterns and the glowing AI core"></td>
<td><img src="docs/screenshots/autumn.png" alt="Autumn: momiji red and ginkgo gold round the house"></td>
</tr>
</table>

## The town

- **The ryokan.** Each department is a tatami room with a wooden veranda and a tiled eave
  round its edge; the middle is left open so you can see everybody at their desks. Each desk
  is a little Japanese corner: a low table with a laptop or monitors, a kotatsu, a bonsai, a
  bookcase, a café table. Plates over the rooms show what is going on ("2 working · 1 need
  you", or "quiet").
- **The courtyard.** The middle cell is kept for it: raked gravel, a koi pond with two red
  bridges, and the AI core, which breathes faster the more of the house is at work.
- **The gate.** A two-storey sanmon where the classmates come in and go home, with an avenue
  of torii and two ponds leading up to it from the street.
- **Around it.** A ring street with telegraph poles and sagging wires; two rows of houses
  (machiya, pagodas, shrines, shops, a school); a river with stone banks, red footbridges,
  willows and lanterns; a covered shōtengai with lantern strings over the street; a shrine
  hill climbed through a tunnel of torii, with a waterfall; Tokyo's towers and a TV tower on
  the horizon; passers-by, cyclists and kei cars.
- **Stroll (W).** The camera comes down to the street and walks it at eye level.
- **Seasons.** Spring sakura, summer green with fireflies, autumn momiji and ginkgo, winter
  snow — pick one in the settings.
- **Tokyo time.** The sky follows the clock in Tokyo, shown next to the name.

## Seeing what needs you

- **Amber means "needs you", red means "stuck".** Those two colours belong to status alone:
  departments are coloured in blues, violets, magentas and cyans, the same colour on the
  sidebar swatch, the plate, the kerb and the roof tiles.
- **Badges only where they matter.** Over heads there is a ? (needs you), a ! (stuck) or a ✓
  (done) — nothing over someone who is simply working. The urgent two are nearly twice the
  size and breathe.
- **Beacons.** A column of amber or red light stands over every department where somebody
  needs you, readable from the farthest zoom. A soft chime sounds when a new one appears
  (the sound button mutes it).
- **Point at anyone** for their name, status and current task.
- **Semantic zoom.** Pulled right out you see department names, colours and beacons; in the
  middle, full plates ("Bilim al · 1 need you · 2 working"); close in, the plates step aside
  for the classmates. Plates never overlap — the more urgent one wins.
- **Fly to a department** by clicking it on the map or in the sidebar (0.8 s, eased). The
  panel lists who is on each task and their status, with **Reply** on anything waiting for
  you. **Esc** flies back; **Whole world** (9) pulls out over the town; **Home** (0) returns
  to the courtyard.
- **Clear view.** Walls on the camera's side of a room turn to glass, the courtyard is open
  to its pond, and the town fades into a light haze the farther out it stands.

## Run it

```bash
npm install
npm run dev          # http://localhost:5274
```

Needs Node 22.13 or newer. Works on Windows, macOS and Linux. Everything stays on your machine:
it reads the agents' own session files and never writes to them.

- **`?demo`** (http://localhost:5274/?demo) runs on a made-up team with six departments whose
  statuses change on their own. Use it for presentations and videos.
- **`npm test`** runs the suite.
- **`npm start`** builds and serves a production copy.

## Supported agents

| Agent | |
| --- | --- |
| Claude Code (desktop and CLI) | ✅ from Bot Crossing |
| Codex | ✅ from Bot Crossing |
| Cursor, OpenCode, Antigravity CLI, Hermes, Kilo Code | ✅ from Bot Crossing |
| **Qwen Code** | ✅ **new in Maxa World** |

The Qwen Code adapter reads `~/.qwen/projects/<cwd>/chats/<session>.jsonl` (honouring
`QWEN_RUNTIME_DIR` and `QWEN_HOME`). It takes titles from the `custom_title` records and the
room name from the `cwd` each record carries. A session counts as running when the CLI's
`<session>.runtime.json` names a live process, and archived sessions are flagged. Qwen has no
URL scheme, so **Open** runs `qwen --resume <id>` in a terminal.

## What is where

| Path | What it is |
| --- | --- |
| `src/agents/chibi.js` | The characters: heads, faces, haircuts, outfits, accessories, cushions; the face sheet; one BatchedMesh for all the pieces |
| `src/world/buildings.js`, `src/world/japan-kit.js` | Workstations and town buildings, generated and painted from the kit atlas |
| `src/world/plots.js`, `src/world/office-decor.js`, `src/world/surfaces.js` | Department rooms: tatami, veranda and eaves, furniture, plates |
| `src/world/courtyard.js` | The courtyard and the AI core |
| `src/world/ship.js` | The gate (Maxa HQ) |
| `src/world/town.js`, `src/world/street-life.js` | The town and what moves in it |
| `src/world/sky.js`, `src/world/sakura-flora.js`, `src/world/planet.js` | Painted sky, trees, seasons |
| `src/game/demo.js` | `?demo` mode |
| `server/harnesses/qwen-code.mjs` | The Qwen Code adapter |
| `tools/bench.py` | Frame-rate benchmark against upstream |

The engine (camera, curved world, crowd navigation, harness scanning) is Bot Crossing's; its
original README is kept in [docs/BOT-CROSSING-README.md](docs/BOT-CROSSING-README.md).

## Credits and licence

- Code: MIT, see [LICENSE](LICENSE). Original engine © 2026 Jarren Rocks ([Bot Crossing](https://github.com/Station-Sciences/bot-crossing)); Maxa World changes by Maxa-Minazuki.
- 3D kits: KayKit and Kenney, CC0 ([credits](public/assets/CREDITS.md)). Everything Japanese in the scene is generated in code.
- "Bot Crossing" is the original project's name and is not used for this fork; see [TRADEMARKS.md](TRADEMARKS.md).

---

## Кратко по-русски

**Maxa World** — форк Bot Crossing. Каждая сессия ИИ-агента (Claude Code, Codex, Cursor, Qwen
Code…) становится маленьким чиби-человечком в японском доме-рёкане. Отделы — это комнаты с
татами вокруг двора со светящимся ядром AI и прудом с карпами кои. Вокруг целый город: река,
торговая аркада, храмовый холм с тории, небоскрёбы Токио, прохожие и машинки. Небо идёт по
времени Токио, есть четыре сезона и режим прогулки по улице (клавиша W).

- Запуск: `npm install`, затем `npm run dev`. Демо: `http://localhost:5274/?demo`.
- Новый агент: **Qwen Code**.
- Тесты: `npm test` (213 тестов, 0 падений на Windows).
- Производительность: в пределах ~3,5% от оригинала на встроенной видеокарте, при этом
  треугольников на четверть меньше ([замеры](docs/performance.md)).
- Видно, кто ждёт тебя: янтарный — «нужен ты», красный — «застрял»; световые столбы над
  отделами, подсказка при наведении, семантический зум, плавный перелёт к отделу и кнопка
  «весь мир» (9).
