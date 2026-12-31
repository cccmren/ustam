---
name: word-sculpture-reel
description: Make a vertical "word sculpture" reel (MP4 with sound) - glowing phrases fly in and assemble into a 3D object (a bouquet of 101 roses, a heart, or a custom shape), the camera dives into one flower until the words are readable, then pulls back to a closing line. One continuous shot, black-violet space, neon bloom. Use when the user asks for a video like the virtflowers "101 roses made of 'I love you' in 100 languages" reel, or says "so'zlardan guldasta", "atirgul video", "so'zlardan yasalgan 3D", "3D gul sayt", "rasmdagi gulni yasab ber", "sevganimga link", "word bouquet", "text made of words 3D reel", "shu uslubda video", or wants a greeting, love, thank-you, holiday or brand reel built from words.
---

# Word sculpture reel

Everything is drawn in code (Three.js in headless Chromium) and scored with a synthesized soundtrack.
No paid services or GPU needed. A 10.6 s reel at 1080x1920 takes a few minutes to render on 4 cores.

Reference studied: https://www.instagram.com/p/DhK8tpgx8t5/ (virtflowers, 10.6 s, 720x1280, 30 fps).

## Why the format works (keep these)

1. **Frame 0 is already a picture.** The headline is on screen and a cloud of particles has the object's outline. Never open on black.
2. **One shot, no cuts.** Assemble, hold a beat, dive, read, pull back, closing line.
3. **The reveal is a change of scale.** From far away the words look like texture. Up close the viewer finds their own language. That is the payoff, so the close-up must be readable.
4. **The dive starts on the musical hit**, just as the object is complete.
5. **Strict palette**: near-black violet, one hero colour in 4-5 tints, one small complementary accent (teal leaves). White is only for highlights and the assembly front.
6. **The last line asks for one action** ("send this to someone") over a calm wide shot, held for at least 2 s.

| Time (reference) | Picture | Sound |
|---|---|---|
| 0-2.3 s | words fly in; a white-hot front climbs from bottom to top | swell |
| 2.3-4.0 s | dive; headline fades | hit, rhythm starts |
| 4.0-6.2 s | slow push into one flower, words readable | steady pulse |
| 6.2-7.5 s | pull back | continues |
| 7.5-10.6 s | wide shot, closing line | continues |

## Workflow

1. **Get the brief.** Needed: the message or occasion, and the language of the on-screen text. Defaults for the rest: bouquet, 101 roses, red palette, 10.6 s. If the user gave a topic, propose the text yourself and go on.
2. **Copy the template** to a work folder outside the repository (use the scratchpad), then install:
   ```bash
   cp -r <this skill>/template <work> && cd <work> && npm install
   ```
   Playwright must be available (`npm i playwright` if `require('playwright')` fails), and `ffmpeg` on PATH.
3. **Edit `config.json`** (table below). For most requests this is the only file to change.
4. **Check the fonts**: `node render.mjs --atlas`, then look at `stills/atlas.png`. Every phrase must be drawn with real letters, no empty boxes.
5. **Check stills before video**: `node render.mjs --stills 0 1.2 2.6 4 5.6 9.5`, then look at `stills/sheet.png` against the checklist.
6. **Render and score** (run the render in the background):
   ```bash
   node render.mjs silent.mp4 --workers 3
   node score.mjs
   ffmpeg -y -i silent.mp4 -i score.wav -c:v libx264 -preset slow -crf 19 -maxrate 20M -bufsize 40M -pix_fmt yuv420p -af "loudnorm=I=-14:TP=-1.2:LRA=11" -ar 48000 -c:a aac -b:a 256k -shortest -movflags +faststart final.mp4
   ```
7. **Watch the motion**: `ffmpeg -y -i final.mp4 -vf "fps=3,scale=160:-1,tile=11x3" -frames:v 1 strip.png`. Look for jumps, flicker and joins between render parts.
8. **Deliver** the MP4 with a caption. Say that you checked the picture but cannot hear the sound.

## config.json

| Key | Meaning |
|---|---|
| `shape` | `bouquet` or `heart` (for heart use `roses: 140`, `camera.wide: 36`) |
| `roses` | number of flowers; the headline must state the same number if it states one |
| `phrases` | up to 128 phrases that cover the surface; 40+ gives variety. They can be translations, names, reasons, wishes, product words |
| `texts` | overlay blocks: `from`/`to` seconds, `y` (0-1), `lines` with style `kicker`, `serif` or `script`. `{n}` becomes the number of phrases |
| `palette` | `words` = [colour, weight] pairs, `rim` = petal edge light, `glow` = background, `hot` = assembly front |
| `beats` | `assembled` (the hit), `macroIn`, `macroOut`, `wide`; the picture and the soundtrack both follow them |
| `camera` | distances: `wide`, `macroStart`, `macroEnd` (smaller = closer), `targetY` moves the object in the wide frame |
| `duration`, `seed` | length in seconds; another seed gives another arrangement |

**Palettes to start from** (words / rim / glow): gold `#ffc45c #ffe2a8 #b9853a` / `#7a4a12` / `#24140a`; blue `#5aa9ff #a8d4ff #2f63b8` / `#173a78` / `#0a1440`; white-pink `#ffd9e4 #ffffff #e79ab4` / `#7d4560` / `#2a0c46`.

**New shape**: add an entry to `shapes.js`. `sample(rnd)` returns a point and its outward normal, and flowers are spread evenly over it. Set `y0`/`y1` to its lowest and highest points, and `core` if the background shows through the gaps.

**Not a flower**: replace `petal()` in `scene.js` with another surface function `P(u, v)` (u from -1 to 1, v from 0 to 1). `bodyGeo` and `wordGeo` work on any such surface.

## Interactive web page (link to send)

Use this when the user wants a site or a link for someone ("sevgan insonimga link"). Three ready pages, each one file:

| File | What it is |
|---|---|
| `web/flower-only.html` | **Default.** No text, no buttons. The bouquet assembles by itself; pinch, wheel or tap a rose to zoom in, zoom out to return, drag to turn. Music starts with the first touch |
| `web/siam-tulips.html` | No text, no buttons. 16 pink Siam tulips with golden tips, yellow-edged collar leaves and tied stems, no vase. **Start here for a flower from a photo** |
| `web/index.html` | With headline, open button, language captions and a letter. Only when the user asks for text |

The user who commissioned this chose the flower-only page: they removed the letter, then the headline and buttons, because finding the words by zooming in is the surprise. Do not add text unless asked.

1. Copy the file to a work folder. Change `PHRASES`, the palette, `<title>` (it shows in the browser tab) and the `claude:search` description.
2. Publish the copy as an artifact with `publish_files`. It starts private: tell the user to open the Share menu, allow anyone with the link, and test it in a private window and on a phone.
3. Suggest one short line to send with the link, such as "Gulga yaqinroq qara", since the page has no instructions.

What keeps the words readable (keep these when editing):
- The vase uses `closed: true`: every row is stretched to run all the way round, so there is no empty seam.
- Rose words are `h: .07-.11` and start at `v0: .48`, where the next petal does not cover them.
- In close-up the bloom drops and petals darken (`bloom.strength`, `uDark`); more glow makes the text foggy.
- Check it at `deviceScaleFactor: 2` with the `slow > 25` quality drop switched off, or a software-rendered screenshot looks dimmer than a phone.

It loads Three.js and fonts from jsDelivr, so it needs internet. Keep private names and messages out of the repository.

### A flower from the user's photo

The result is that flower's shape and colours built from words, not a copy of the photo. Say so.

1. Read the photo: petal count, outline and tip; how far each ring opens; colour at base, middle and tip; leaves; stems, vase or wrap; number of flowers.
2. Copy `web/siam-tulips.html` and change:
   - `WHORLS`: one row per ring of petals, `[petals, lean outwards, belly, height, half width, lift]`. `NP` must equal the sum of the petals.
   - `petalWords(u, v)` and `petalTint(u, v)`: word and petal colours, `v` runs from base to tip.
   - `blade(length, width, droop, fold)` for leaves; the stem block for stems.
   - `sample` in `SHAPES`: fixed rings of flowers. `roses` in the config must equal the number of places.
3. Look at it from four sides (turn by 90 degrees) and in close-up before sending.

Traps found while making it:
- Few flowers (under about 30) placed at random leave a hole on one side. Use even rings.
- Words on a thin tube sink into it: the lift must exceed `r * (1 - cos(half the angle a word covers))`.
- A surface without `tint` takes the default dark green; a light default shows as a grey patch between flowers.
- Dark petals lose the flower's colour from afar; the `vT*vT*.55` term in the body shader keeps it.

## Checklist for stills

- 0 s: headline readable, cloud visible but not burnt to white.
- Assembled: a clear gap between the headline and the object; the outline reads at phone size.
- Close-up: at least 15 phrases readable, one flower fills most of the width, no empty background in the middle.
- End: closing line clear of the object; nothing important in the bottom 15% (Instagram's interface covers it).

## Rules

- **Numbers must be true.** Use `{n}` for "in N languages" and make sure every phrase is a different language. Do not write "100 languages" with 55 phrases.
- **Check translations.** Add a language only if you are sure of the phrase. Ask the user to have a speaker check any that matter.
- **Take the technique, not the piece.** Write a new headline and closing line, and do not reuse the reference's text, footage or audio.
- `render(f)` must depend only on the frame number: no `Math.random`, no state between frames. Parts are rendered in parallel and joined.
- Do not commit `node_modules`, stills or rendered videos to the repository.

## Known traps

- Farthest-point sampling (`spots`) must keep the chosen point in a constant before the inner loop, or all flowers land in two places.
- Overlapping loose words add up quickly: if frame 0 burns out, lower the `.62` in the word shader's `mix(uGain*lit,.62,k)`.
- An overlay line that is too wide stops the render with an error: shorten the line.
