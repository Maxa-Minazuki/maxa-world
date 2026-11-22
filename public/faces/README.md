# Faces of the class

Every bot in Maxa World wears a classmate's face. Until this folder has a `manifest.json`,
the colony draws anime-style placeholder portraits, so it works out of the box.

## Adding the group's photos

1. Put the photos in this folder — one sub-folder per person is tidy, but any path works.
   Head-and-shoulders, face roughly centred. Photos are centre-cropped to a square, so a
   portrait or square shot is best. JPG or PNG, around 300–600 px is plenty.
2. Copy `manifest.example.json` to `manifest.json` and list everyone:
   - `name` — shown on the bot's card.
   - `hoodie` — the colour of their hoodie (and hood) in the colony.
   - `hair` — the colour of their backpack.
   - `photo` — the one photo everybody needs.
   - `moods` — optional extra photos for `happy`, `work`, `think`, `sad`, `sleep`.
3. Reload the page.

**One photo per person is enough.** Any mood without its own photo is painted over the main
one: a blush and sparkles for *happy*, a screen-glow and `</>` for *work*, a `?` for *think*,
a blue cast and a tear for *sad*, a dim and `Zz` for *sleep*. Separate photos with real
expressions are funnier, though — and make a great clip for the group's reaction video.

Up to 24 people. Bots are dealt to people from a hash of the session id, so the same session
keeps the same face across reloads, and nobody repeats while there are faces to spare.

## Which mood shows when

| Agent is… | Mood |
| --- | --- |
| working (a session is running) | `work` |
| waiting on you, thinking | `think` |
| blocked (errored) | `sad` |
| finished, PR merged, cheering | `happy` |
| asleep (no activity for 3 days) | `sleep` |
| anything else | `neutral` (the main `photo`) |

> Ask everyone before their photo goes into a public repository.

---

**RU коротко:** положите фото в эту папку, скопируйте `manifest.example.json` в `manifest.json`
и впишите всех (имя, цвет худи, фото). Достаточно одного фото на человека: остальные настроения
нарисуются поверх. Перед публикацией репозитория спросите согласие у каждого.
