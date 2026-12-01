# Pixel Character Creator

Make a DS-era overworld sprite in the HeartGold/SoulSilver style (big textured hair, small face, short body, near-black outlines) in the browser: pick a body type, skin tone, hair, outfit and accessories, walk it around a little route, and export a 4-direction walking sprite sheet.

![Sample sprite sheet](docs/sample-sheet.png)

Open `index.html` in any browser. It's a single self-contained file with no install and no server.

## Features

- **Boy / Girl** body types (the girl type adds lashes and swaps to a matching hairstyle and skirt; every item works on both)
- **Skin tone and eye color**: presets plus a custom color picker, and optional rosy cheeks
- **10 hairstyles**: bald, short, spiky, curly, buzz, bob, long, ponytail, twin tails, bun; any color, plus hair-tie color
- **Outfits**: T-shirt, long sleeve, tank top, jacket, vest, hoodie, dress · pants, shorts, skirt · sneakers, boots, slip-ons
- **Extras**: cap, beanie, beret, sun hat, bow · round glasses, shades · backpack, satchel · scarf
- **All 4 directions** with walk frames; use the D-pad or arrow keys to turn and walk
- Shading and outlines are generated from each color you pick, with hue-shifted shadows like hand-made sprites
- Randomize, undo/redo (Ctrl+Z / Ctrl+Shift+Z), and shareable character codes
- Your last character is remembered in the browser

## Export

- **Sprite sheet PNG**: 128×128 at 1× (4×4 frames of 32×32). Rows: down, left, right, up. Columns: stand, step, stand, step.
- **Current frame PNG**: a single 32×32 frame in the direction you're facing.
- Scales: 1×, 2×, 4×, 8× (nearest-neighbor, so pixels stay crisp). Transparent background.

## Project layout

```
index.html      built, self-contained app (open this)
src/engine.js   sprite engine: body templates, item masks, palette ramps, renderer
src/app.html    UI template (engine is inlined at build time)
build.js        node build.js -> regenerates index.html
```

### How sprites are built

The body is a region template: every pixel names a body region (head, torso, sleeve, leg, shoe…) and a tone (base, shadow, light, outline). Clothing recolors regions, so a T-shirt and a tank top differ only in which regions take the shirt color or the skin color. Hair, hats and accessories are small ASCII masks for the front, back and side views; the right-facing view mirrors the left. Any colored pixel that touches empty space automatically becomes that color's outline.

To add an item, add a mask to the matching table in `src/engine.js` (`HAIR`, `HATS`, `BAGS`, …) and run `node build.js`. The UI picks it up automatically.
