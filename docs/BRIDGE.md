# Connecting the 3D tool (two edits to `public/index.html`)

Put the current 3D tool into `public/`: **`index.html` plus every asset file beside it**
(`plans.js`, `art.js`, `poster.js`, `poster2.js`, `lift.js`, `ducati.js` and each car file:
`f50.js`, `porsche.js`, `g63.js`, `mbss.js`, `f40.js`, `revu.js`, `cuda.js`, `pagani.js`, `mclaren.js`).
`index.html` loads them as `./name.js`, so they must sit in the same folder.

> Before launch, replace the cars and artwork that are licensed for non-commercial use only
> (McLaren F1, SS Roadster, F40 LB, Hemi 'Cuda) or have no license on record (F50, 911,
> posters, F50 artwork). Update `CARS` in index.html and `api/_lib/labels.js` together.

## Edit 1 — paste the bridge

Open `public/t1-bridge.inc.js`, copy **everything**, and paste it into `index.html`
inside the big `<script type="module">`, directly **above the last line of that script**:

```js
frame();
</script>
```

so it ends like this:

```js
  ... (bridge block) ...
  window.dispatchEvent(new Event('t1:ready'));
}
frame();
</script>
```

## Edit 2 — load the save layer

Directly below that `</script>`, before `</body>`, add:

```html
<script type="module" src="./t1-save.js"></script>
```

That's all. The tool works exactly as before. On top of it you now get **Save build / PDF /
My builds** buttons under the logo, the sign-in card, and activity tracking.

## What the bridge uses from index.html

`state, PLAN_ID, PLANS, CARS, RW, WALLS, PARTS, PRESETS, FLOORS, VIEWS, LIFT, bays, carPaint,
setBay, setCarsMode, setCarPaint, setWallFinish, setPart, setLiftUnder, setMode, goView, tween,
camera, controls, renderer, renderHQ, captureEnv, envDirty, syncMirrorLights, G, H, MX, XMAX, Z1, kick`.
If any of these are renamed in a later version of the tool, update the bridge to match.

## Test locally

```bash
npm install
npx vercel dev          # http://localhost:3000  (needs the Vercel env vars, see SETUP.md)
```
Open the page, click **Save build**, sign in with the emailed code, save, then **PDF**.
