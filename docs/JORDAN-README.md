# Terminal One — Garage Loft Interactive Space

A self-contained 3D garage configurator built with Three.js. This folder is the complete live build, exactly as it's served today (133 files, ~267 MB).

## Run it locally

The page loads its assets with `<script>` tags and needs a web server. Opening `index.html` straight from the disk won't work. From this folder:

```
python3 -m http.server 8080
```

Then open http://localhost:8080. Any static host works the same way, for example Netlify, Vercel, S3 + CloudFront or nginx. There is no build step.

## External dependencies (loaded from CDNs)

- Three.js 0.169.0, from `cdn.jsdelivr.net` (import map in `index.html`), including addons such as GLTFLoader, the meshopt decoder and post-processing.
- jsPDF 2.5.2, from `cdn.jsdelivr.net`, used for the "Get my garage plan" PDF.
- Google Fonts: Inter, Space Grotesk, JetBrains Mono and Playfair Display.

To self-host these, change the URLs in `index.html`.

## What's in the folder

| Path | What it is |
|---|---|
| `index.html` | The whole app: markup, CSS and JS in one file. It is readable and not minified. |
| `<id>.js` | One car model per file (desktop quality). |
| `m_<id>.js` | The same car, lighter for phones and tablets. These are loaded when the screen is ≤ 820 px or the pointer is coarse. |
| `lift.js` | The 4-post car lift model. |
| `ducati.js` | The motorcycle model (Cars → Motorcycles). |
| `art.js` | The default feature-wall artwork. |
| `art/<id>.jpg`, `art/t/<id>.jpg` | The feature-wall artwork library: full size and thumbnails. |
| `plans.js`, `plans3d.js` | Floor-plan line drawings (used in the PDF) and top-down plan renders (used by the plan picker). |
| `tour/*.jpg` | Images for the welcome screen and the highlight cards. |
| `poster.js`, `poster2.js` | No longer used, since the wall posters were removed. They are safe to delete. |

### Asset file format

Each asset `.js` file sets one global:

```
window.__A=window.__A||{};window.__A["<id>"]="<base64>";
```

The base64 is a binary glTF (`.glb`), compressed with meshopt and with WebP textures. `loadAsset()` in `index.html` adds the script tag, decodes the base64 and hands the bytes to GLTFLoader. This was done so the build could be hosted as plain files. On a normal host you can switch these to real `.glb` files, which are about 25% smaller and can be cached by the browser, and load them with `GLTFLoader.load()`.

## Main code landmarks in `index.html`

Search for these names:

- `PLANS`: the five floor plans (A1, A2, B1, B2, C). Widths are 25 / 25 / 20 / 20 / 17 ft. A plan is picked with `#plan-a1` … `#plan-c` in the URL, or from sessionStorage.
- `CARS`, `CAR_MAKE`, `CAR_YEAR`, `CAR_ICONS`, `MAKES`: the car catalogue. `len` is the real-world length in feet, and the model is scaled to it on load. `paint` lists the material names that "Edit color" changes. `credit` is the CC BY attribution shown on the Model credits page.
- `loadCar()`: loads, scales, centres and shadows one car.
- `LIFTS`, `setLift()`, `setLiftUnder()`: up to 4 lifts, each with an optional car underneath.
- `ART_LIB`, `ART_LOCS`, `chooseArt()`: the feature-wall artwork.
- `RW`, `setWallFinish()`, `PARTS`, `setPart()`, `FLOORS`, `applyFloor()`: finishes.
- `applyMezz()`, `applyFurn()`, `applyArt()`, `applyTime()`, `applyQuality()`: scene toggles.
- The roof structure (open-web joists 2′-2″ deep at 6′-3″ on centre), the skylight (`SKY`) and the fan (`fan()`) all follow the architectural permit set.
- `#tour`, `#tips`, `#planStart`: the welcome screen, the highlight cards, the coach-mark tips and the plan picker.
- `T1_BACKEND`, `T1_FN`: the "Get my garage plan" lead form. It posts to Supabase Edge Functions (`submit-plan`, etc.). No secret keys are in this file; those live in Supabase → Edge Functions → Secrets. `SPARK_ACTION` is empty and is the place to paste the Spark registration form URL if that's wanted.

## Adding a car

1. Start from a CC BY 4.0 (or otherwise licensed) `.glb`. Compress it with gltf-transform: meshopt, WebP textures at max 2048 px for desktop and 1024 px for the mobile copy.
2. Base64-wrap it into `<id>.js` and `m_<id>.js` in the format above.
3. Add an entry to `CARS`, with `len` = the real length in feet, `paint` and `credit`. Also add entries to `CAR_MAKE`, `CAR_YEAR` and `CAR_ICONS` (a white side-view silhouette PNG, 44 px tall, nose facing left). If the make is new, add it to `MAKES`.
4. If the car parks nose-in, set `flip:true`.

## Licensing

The car models are third-party CC BY 4.0 assets. Their credits are listed in the app (Model credits link, bottom right) and in each `CARS[...].credit`, and those credits must stay visible. One exception: the Chevrolet Camaro (`cam69`) has no credit line yet, because its source wasn't confirmed.
