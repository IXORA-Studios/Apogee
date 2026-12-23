# Near view, engine prototype

A test bench, not part of the app: nothing here is built or deployed. It proves the renderer planned for the near view with the two Raptors as the load.

**Open it:** `npm run dev`, then `/proto/near-view/index.html`. "Test the speed" at the bottom of the panel measures seven fixed scenes; `#bench` in the address runs it by itself.

| File | What it does |
|---|---|
| `engines3d.js` | The engines: one mesh per kind, three levels of detail, drawn many times in one call, each with its own place, tilt, throttle and heat. Also the app's hull and booster as company |
| `flame.js` | The flames, drawn into a half-size picture: a jet per engine with its shock diamonds, and one shared plume further down |
| `view.js` | One picture: shadow map, models, flames, glow, everything together |
| `gl.js` | Small WebGL2 helpers and the surroundings used for reflections |
| `main.js` | The test bench: layouts, engine start and shutdown, controls, speed test |
| `mesh/` | Turns the Blender masters into the light meshes and textures |

## The light engines

| | Master | Light | Middle | Far |
|---|---|---|---|---|
| Sea level, triangles | 2,730,610 | 19,427 | 3,578 | 568 |
| Vacuum, triangles | 5,361,444 | 27,789 | 5,624 | 953 |

Share of the visible master surface more than 1 cm away from the light mesh: 0.06% (sea level), 0.23% (vacuum). Those are mostly single nuts and lugs, which are baked into the textures.

- Turned parts (bells, rings, nozzle extension) are rebuilt from their outline with even slices, for every level of detail.
- The vacuum nozzle's ribs come from one baked 5 degree strip, used 72 times.
- Castings and pipes are simplified to 3 mm. Parts under 3 cm, bolts and screws are baked. Faces that can never be seen are removed.
- No engine numbers or lettering. The IXORA mark (Locked, one ink, faint) sits near the edge of the bell instead: 8.9 cm wide on the sea-level engine, 10.2 cm on the vacuum engine, above its ring (the sizes in `MARK` include the empty margin round it). `MARK` in `engines3d.js` places it; `assets/mark.webp` is the picture.

## Rebuild the meshes

Needs `pip install bpy embreex xatlas scipy pillow` and, in `mesh/`, `npm i --no-save meshoptimizer`.

```
cd proto/near-view/mesh
python3 dump.py <folder with the two .blend files>
python3 low.py sea_level 3 30 64 && python3 low.py vacuum 3 30
python3 bake.py sea_level && python3 bake.py vacuum
python3 export.py && python3 check.py
```

Then copy the `.bin`, `.mesh.json` and `.webp` files into `assets/`. `node proto/near-view/mesh/hulls.mjs` rebuilds the hull and booster.
