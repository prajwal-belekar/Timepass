# KahoNa — your photo in "I love you", 60 languages

A responsive Next.js + TypeScript + Tailwind + Canvas 2D web app that turns a
photo into a portrait made of ~2,000 tiny **"I love you"** phrases in 60
languages. **Free to use — no payments, no prices, no watermark, no uploads.**
The photo is processed only in the visitor's browser.

> Working brand name: **KahoNa**. Rename it in [`lib/brand.ts`](lib/brand.ts)
> only — header, footer, captions and the download filename follow.

## Run it

```bash
npm install
npm run dev        # http://localhost:3000
npm run build && npm run start   # production
```

No environment variables are needed (`.env.example` has one optional value
for social previews). Deploy to any Node host / Vercel as-is.

## Layout

Dark-brown studio: a large rounded canvas stage on the left and a narrow
control panel on the right; they stack on mobile (panel first, then the
stage). Before upload, the panel shows the headline, a short description and
**Choose a photo**, while the stage plays the sample animation. After upload
the panel switches to crop controls, then to portrait controls.

## The ~15-second animation

All frames composite pre-rendered canvas layers (halo ring, warm word wall,
blurred underlay, finished artwork) — no thousands of words are redrawn per
frame, so it stays smooth on low-cost Android phones.

1. **0–3s** — "I love you" types letter by letter, large glowing ivory serif
   with a blinking cursor.
2. **3–4.5s** — hold.
3. **4.5–6s** — phrases in other languages fade in around it (ivory, peach,
   gold).
4. **6–12s** — they multiply and shrink into a dense wall of tiny words,
   **colouring simultaneously**: each row crossfades from warm
   ivory/peach/gold to its photo colours in the same motion it shrinks into
   place, while a soft blurred underlay fades in beneath — so the person
   emerges exactly as the words align, with no separate colour beat.
   Caption 1 appears at the top in italics for the first half of the fill
   *(edit `ANIMATION_CAPTIONS.caption1` in `lib/brand.ts`)*; from 9s the
   caption changes to Caption 2 and the hint **"Touch and hold the photo"**
   appears.
5. **12–15s** — finished portrait held, with the phrase count and a
   **Replay** button on the stage.

With **reduced motion** enabled, the finished portrait is shown directly.

## Portrait looks

- **Warm ivory (default)** — sepia treatment on dark brown: bright areas in
  ivory words, shadows in dark-brown words, strong contrast, dense text.
- **Full colour** — words take the original photo colours.

The switch re-renders with the same layout and replays the animation.

## Hover

The word under the pointer is highlighted on the finished portrait —
mouse hover, pen, a finger tap or drag included: a glowing
marigold-ringed pill with an enlarged bright-ivory copy of the phrase
drawn in place, plus (when not holding) a chip naming the phrase and
its language. Mouse hover follows word-to-word and clears on leave; a
quick finger tap leaves the word highlighted for a few seconds; while
press-and-holding, the highlighted word stays lit under your finger
inside the zoom.

## Zoom

Several ways to zoom the finished portrait (the view is shared, so they
compose — press-and-hold temporarily takes over and returns to the
wheel/button zoom on release):

- **Press-and-hold** — smoothly zooms to ~3× toward the pointer (see
  Touch & hold): big readable words in the photo's original colours
  inside the soft colour circle, with a dark language pill at the centre.
- **Click** (mouse/pen) — a plain click toggles a persistent 3× zoom
  centred on the clicked word; click again to reset. (A finger tap still
  just highlights the word — see Hover.)
- **Mouse wheel** over the stage — zooms toward the cursor, 1×–3×, with
  a live `N.N×` badge. Scrolling stays available at the 1×/3× limits.
- **Double-click / double-tap** the stage — toggles 3× at that point,
  double-click again to reset.
- **On-stage + / − buttons** (right edge) — step zoom in/out; a `1×`
  reset button appears while zoomed. Works with finger taps too.

## Touch & hold

Press and hold (finger or mouse): the view smoothly zooms to ~3× toward the
pointer, the **original colours** are revealed inside a soft-edged circle
around the pointer (a radial-gradient mask over the full-colour twin render —
handy in Warm ivory mode), and a small label names the **language of the word
under the pointer**. It follows the pointer and zooms out on release. Page
scrolling and the long-press menu are blocked while holding
(`touch-action: none`, context-menu suppression).

## Cinematic particle text (`/cinematic`)

A full-screen Three.js + GSAP piece (custom GLSL particle shader, lazy-loaded
so the studio stays light): thousands of glowing cyan/turquoise particles —
sampled from real text on an offscreen canvas, with sparse red glitch
accents — converge out of darkness, flicker and glitch-burst, hold readable,
then scatter and disintegrate before fading out; the sequence loops. Depth
comes from per-particle z/scatter, ambient dust and pointer parallax; grain,
scanlines and a vignette finish the frame. Type any phrase in the bottom bar
and press **Replay** to project it (particle count adapts to screen size;
reduced-motion shows the formed text statically). If WebGL is unavailable
(some in-app browsers), an automatic Canvas-2D twin renderer plays the
identical sequence. Entry points: the header **Cinematic** link and the
studio panel button. Component:
`components/ParticleTextEffect.tsx`, reached from the header **Cinematic**
link.

## Controls after upload

- **Ending caption** text box — Caption 2, editable live (also the
  `caption2` default in `lib/brand.ts`).
- **Warm ivory / Full colour** switch.
- **Download image** (WebP, generated locally), **Play again**,
  **Choose another photo**.

## Tech map

| Area | Where |
|---|---|
| 60 languages, fonts, RTL | `lib/languages.ts`, `lib/fonts.ts` |
| Mosaic engine: EXIF fix, colour sampling/sepia ramp, full-colour twin canvas | `lib/mosaic.ts` |
| 15s animation, layered compositing, 3× hold-zoom + colour circle + dark language pill, reduced motion | `components/MosaicStage.tsx` |
| Crop screen (drag/pinch/slider, Use this photo / Cancel) | `components/Cropper.tsx` |
| Studio layout + panels (upload / progress / controls) | `components/GeneratorApp.tsx` |
| Sample animation on the stage before upload | `components/SamplePortrait.tsx` |
| Brand + captions | `lib/brand.ts` |

Fonts: Noto families for all scripts are awaited (`document.fonts.load` with
per-family samples and timeouts) before any word is drawn; failures fall back
to the device font for that script instead of blocking.

## Your own sample image

The stage sample is woven from a built-in illustration
(`sampleSvgString()` in `lib/mosaic.ts`). To use your own photo, save it to
`public/sample-photo.jpg` and load it in `loadSamplePortrait()` in place of
the SVG (keep the `drawCover(ctx, img, 1080, 1440)` call) — everything
downstream stays the same.

## Tests (all passing, screenshots in `test-output/`)

- `npm run typecheck && npm run build` — clean; only `/` and `/privacy` routes.
- `scripts/e2e-hover-quick.py` — plain mouse hover highlights the word
  under the cursor (pill + phrase/language chip), follows between words,
  clears on leave, and press-and-hold still works afterwards.
- `scripts/e2e-hover-zoom.py` — clean hover highlight, wheel zoom +
  badge, +/− buttons, double-click zoom/reset, mobile tap + zoom buttons.
- `scripts/e2e-hover-user.py` — same checks on a user-generated portrait
  after the full animation (desktop mouse), plus mobile finger tap
  (highlight persists after lift), touch drag (highlight while holding)
  and after-drag.
- `scripts/e2e-simultaneous.py` — mid-fill screenshots proving colour arrives
  WITH alignment (top rows photo-coloured while lower rows still shrinking
  in), plus the brighter final portrait.
- `scripts/e2e-studio.py` — mobile + desktop layout, typing beat, crop screen
  (Use this photo / Cancel / slider), caption 1 & 2 beats, final hint+count,
  hold-zoom, live caption editing, look switch (count unchanged), real
  download (WebP ~1.8 MB), Play again, Choose another → crop, reduced motion.
- `scripts/e2e-presentation.py` — frameless portrait presentation (glow +
  soft shadow, no bordered box) on desktop/mobile; no horizontal overflow.
- `scripts/e2e-cinematic-fallback.py` — same sequence with WebGL disabled
  (Canvas-2D fallback), entered via the studio panel button.
- `scripts/e2e-cinematic.py` — particle-text forming / stable /
  disintegrating screenshots, custom phrase replay, mobile viewport.
- `scripts/e2e-click-zoom.py` — click-to-zoom toggle (3× at the word,
  click again resets), 3× press-and-hold with dark language pill, mobile
  tap highlight regression.
- `scripts/e2e-hold-quick.py` — hold on the final sample: 3× zoom, language
  label following the pointer (Turkish → Bengali), smooth release.
- `scripts/e2e-colourcircle-quick.py` — Warm ivory hold over teal clothing:
  original teal colours inside the soft circle, sepia outside.
- `scripts/e2e-step1b-rotation.py` — EXIF-rotated JPEG lands upright; PNG opens.
