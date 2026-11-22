# Maxa World

**An anime spring town where every AI coding session on your machine is a classmate at work.**

![Maxa World by day: a Japanese town under a snow-capped peak, cherry trees in bloom, department plates over each street](docs/screenshots/hero-day.png)

Each Claude Code, Codex, Cursor or Qwen Code session becomes a member of group **IS23-11k**,
wearing their own face. They walk out of Maxa HQ, settle into a street named after their
repo, and work on a laptop while the session runs. When a session needs you, their face
changes and a `?` goes up. When one fails, they look sad. When one finishes, they cheer.

▶ **[Watch the demo video](docs/maxa-world-demo.webm)** (1 min, recorded in `?demo` mode)

Maxa World is a fork of [Bot Crossing](https://github.com/Station-Sciences/bot-crossing) by
Jarren Rocks (MIT). It is not affiliated with or endorsed by that project.

## What changed from Bot Crossing

| Brief | What Maxa World does |
| --- | --- |
| Fork under its own name | Renamed throughout: *Maxa World*, with its own HQ, crew and world |
| Agents get the faces of group IS23-11k | A face atlas with one row per classmate, built at runtime from `public/faces/` ([how to add photos](public/faces/README.md)). Until photos are added, drawn anime portraits stand in |
| The face changes with the agent's mood | Six moods (neutral, happy, work, think, sad, sleep), picked from what the session is doing. One photo per person is enough: the other moods are painted over it |
| New environment | A painted anime spring: a snow-capped peak and cumulus banks in the sky shader, cherry trees and stone lanterns built in code, a Japanese town of machiya, pagodas, shrines, tea houses and ramen stalls, stone-paved streets, and Maxa HQ, a castle keep with a vermilion stair |
| Support for one new AI agent | **Qwen Code** adapter (`server/harnesses/qwen-code.mjs`), written against the file layout of `@qwen-code/qwen-code` 0.28 |
| Tests pass, performance does not drop | 212 tests, 0 failures on Windows (four upstream tests that failed on Windows are fixed). Frame rate equal to upstream on an integrated GPU, with 14% fewer triangles ([measurements](docs/performance.md)) |

QuillHQ-style department plates were added on top: every street shows what its classmates are
doing ("2 working · 1 need you", or "quiet"). Working classmates now type on a glowing laptop
instead of swinging a hammer.

<table>
<tr>
<td><img src="docs/screenshots/classmates.png" alt="Classmates in hoodies with their faces, walking down the stair from Maxa HQ"></td>
<td><img src="docs/screenshots/card.png" alt="A classmate's card: their face in the current mood, name, session title and status"></td>
</tr>
<tr>
<td colspan="2"><img src="docs/screenshots/night.png" alt="The town at night: paper windows and lanterns glowing under the dark peak"></td>
</tr>
</table>

## Run it

```bash
npm install
npm run dev          # http://localhost:5274
```

Needs Node 22.13 or newer. Works on Windows, macOS and Linux. Everything stays on your machine:
it reads the agents' own session files and never writes to them.

- **`?demo`** (http://localhost:5274/?demo) runs on a made-up class with six departments
  (SELUNEA, Bilim al, TENSEI, Engineering, Design Studio, QA Lab) whose statuses change on
  their own. Use it for presentations and for the video.
- **`npm test`** runs the suite.
- **`npm start`** builds and serves a production copy.

## The faces of IS23-11k

Put photos in `public/faces/`, list everyone in `public/faces/manifest.json` (copy
`manifest.example.json`), and reload. Details are in [public/faces/README.md](public/faces/README.md).

| The session is… | The face shows |
| --- | --- |
| running | `work`: focused, screen-glow |
| waiting on you | `think`: a `?` |
| failed | `sad`: a tear, a blue cast |
| finished, merged, cheering | `happy`: blush and sparkles |
| idle for three days | `sleep`: dimmed, `Zz` |
| anything else | `neutral` |

A session always gets the same classmate (dealt from a hash of its id), and nobody repeats
while there are faces to spare. Click a classmate to see their name, their face in the current
mood and the session they are on.

## Supported agents

| Agent | |
| --- | --- |
| Claude Code (desktop and CLI) | ✅ from Bot Crossing |
| Codex | ✅ from Bot Crossing |
| Cursor, OpenCode, Antigravity CLI, Hermes, Kilo Code | ✅ from Bot Crossing |
| **Qwen Code** | ✅ **new in Maxa World** |

The Qwen Code adapter reads `~/.qwen/projects/<cwd>/chats/<session>.jsonl` (honouring
`QWEN_RUNTIME_DIR` and `QWEN_HOME`). It takes titles from the `custom_title` records and the
street name from the `cwd` each record carries. A session counts as running when the CLI's
`<session>.runtime.json` names a live process, and archived sessions are flagged. Qwen has no
URL scheme, so **Open** runs `qwen --resume <id>` in a terminal. Eight tests cover it in
`test/qwen-code.test.mjs`.

## What is where

| Path | What it is |
| --- | --- |
| `src/world/sky.js` | The painted sky: peak, ridges and cumulus banks in the dome shader, lifted to stand on the curved world's edge |
| `src/world/sakura-flora.js` | Cherry trees and stone lanterns, generated in code |
| `src/world/japan-kit.js`, `src/world/buildings.js` | Japanese buildings, generated but painted from the kit atlas so each is still one draw call |
| `src/world/ship.js` | Maxa HQ, the castle keep |
| `src/agents/face-pack.js` | The class's face atlas: photos, overlays and placeholder portraits |
| `src/agents/astronauts.js` | Classmates: hoodie and hood colours, photo faces, the laptop |
| `src/game/colony.js`, `src/world/plots.js` | Department plates with live status |
| `src/game/demo.js` | `?demo` mode |
| `server/harnesses/qwen-code.mjs` | The Qwen Code adapter |
| `tools/bench.py` | Frame-rate benchmark against upstream |

The engine itself (camera, curved world, crowd navigation, harness scanning) is Bot
Crossing's, and its original README is kept in [docs/BOT-CROSSING-README.md](docs/BOT-CROSSING-README.md).

## Credits and licence

- Code: MIT, see [LICENSE](LICENSE). Original engine © 2026 Jarren Rocks ([Bot Crossing](https://github.com/Station-Sciences/bot-crossing)); Maxa World changes by Maxa-Minazuki.
- 3D kits: KayKit and Kenney, CC0 ([credits](public/assets/CREDITS.md)).
- "Bot Crossing" is the original project's name and is not used for this fork; see [TRADEMARKS.md](TRADEMARKS.md).

---

## Кратко по-русски

**Maxa World** — форк Bot Crossing, где каждая сессия ИИ-агента (Claude Code, Codex, Cursor,
Qwen Code…) становится одногруппником из **ИС 23-11к** с его собственным лицом. Мир сделан в
стиле аниме-весны: гора со снежной шапкой, цветущая сакура, японский городок, ночные фонари.
Устроено как офис в QuillHQ: у каждого отдела есть табличка со статусом, работающие
одногруппники печатают на ноутбуках.

- Запуск: `npm install`, затем `npm run dev`. Демо-режим: `http://localhost:5274/?demo`.
- Фото группы: [public/faces/README.md](public/faces/README.md). Хватит одного фото на
  человека, остальные настроения дорисуются поверх.
- Новый агент: **Qwen Code**.
- Тесты: `npm test` (212 тестов, 0 падений на Windows).
- Производительность: на уровне оригинала, треугольников на 14% меньше ([замеры](docs/performance.md)).
