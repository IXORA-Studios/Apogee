# The near stage: ship and booster up close

What you see when you fly to a Starship in the replay. Code: `src/close/near/`, models: `public/models/near/`.

| File | What it does |
| --- | --- |
| `parts.js` | What every moving part does at one moment: each engine's thrust, heat, tilt and last flare, the flaps, the grid fins, the payload door, and what the air does (glow, fog). Pure and tested. Knows nothing about drawing |
| `stage.js` | Draws one craft at its own scale in metres and sets the picture into the globe's view at the right depth. Picks the level of detail and gives up detail when frames come late |
| `ship.js`, `engines3d.js` | The finished ship, the two Raptors, and the booster built in code (`vehicle.js`) until its model is finished |
| `flame.js` | One jet per engine, and the shared plume below them |
| `pool.js` | The pictures a craft is drawn into: only the part of the view it covers, as smoothing edges costs the same for every pixel held, empty or not |
| `air.js` | Fog near the speed of sound, plasma on the way home |
| `smoke.js` | Clouds at the pad and at the catch, cold gas on the pad |

Rules:

- **Everything follows from the flight time.** No effect remembers anything, so the clock can be dragged both ways and nothing moves while it stands still.
- **It is an estimate, never telemetry.** SpaceX does not publish what engines, flaps and fins do. The movements are what the published plan would ask for, checked against the webcast of Flight 16. Don't label them as real or live.
- **Until the models have arrived, or if they can't be loaded, the simple ship is drawn** (`vehicle.js`, `plume.js`).
- Small pictures come first; the full ones only on computers, and only when the camera is close. The models are fetched when a craft is first near, never at the start of the app.
- A graphics chip prepares an effect only when it is first drawn, which takes time. So once a craft is reached, fire, fog and smoke are each drawn once fully transparent (`warm` in `stage.js`), one a picture. A new effect belongs in there too.
- The ship's file format is described in its `ship.mesh.json`: parts with pivots and axes, three levels of detail. The finished Super Heavy uses the same format.

## How the flight itself is worked out

- **Climb** (`src/launch/profile.js`, `LEAN`): speed and lean from the vertical are two smooth curves; height and distance follow from them. So the path has no corners, and the nose points where the craft flies.
- **Deployment** (`flightAt`, `pez`): the ship stands upright with its door facing backwards; each Starlink leaves behind it and follows along the orbit. Count and rhythm as Flight 16's counter showed them.
- **Way home** (`homeWay`, `homeNose`, `homeLift`): the last four minutes are read off Flight 16's webcast (attitude icon, clock, speed, height, the coast below): over the coast north of South Padre Island, a right turn over the Gulf, back from the north-east, a swivel at about 50 s, then over the tower and into the arms while it flips. The belly always meets the air. It is a reading of one flight, good to about 10 to 20 degrees and a few kilometres, and the pattern for other Starship returns.
- **Pad 2's arms** reach about 150 degrees from north (`TOWER`), measured on the drone's look round the tower.
- **Paths** (`src/close/lines.js`) are drawn in the scene: behind the planet pixel by pixel, before every craft and flame.
- **Fog and plasma**: neighbouring pixels look at 16 different places in each step (`order` in `air.js`), and `SOFT` takes the mean over exactly those 16. No grain is left, without more steps.

## A finished craft's files

`src/close/near/ship.js` loads any finished craft by its name: `<name>.mesh.json`, `<name>.bin` and the pictures `<name>_n`, `<name>_new` and `<name>_flown` (`.webp`, and the same with `_small` for phones). The layout is the one of the modeller's `scripts/ship/pack.py`.

What `booster.mesh.json` holds:

- `parts`: `hull`, `grid_fin_belly`, `grid_fin_right`, `grid_fin_left`, and if the steering arms move, `steering_arm_cover` and `steering_arm_rod`. Each has three `lods` (close, middle, far). A fin has a `pivot` on its shaft and an `axis` that points straight out from the hull.
- `engines`: all 33, `{ kind, at, turn }`, in any order; the app finds the nearest place in its own table. `swivel`, and `arms` (`engine`, `lower`, `upper`, `across`) as in the ship's file.
- `rolled_steel`: the part of the picture with bare steel, as in the ship's file.
- `index` may be `u16` or `u32`.
- Axes as everywhere: x to the right seen from the bare side, y up from the foot of the booster, z towards the bare side, metres.
- Optional `ppm`: at how many pixels to a metre the close and the middle version begin (`[18, 6]` when it is missing). The app goes by size on the screen, not by distance, with a little slack at each step.

- `stack`: how high the ring is that the ship stands on, and `catch`: the underside of the catch points on the side fins. Both have to match `BOOSTER.h` and `BOOSTER.pin` in `src/launch/starship.js`; a test checks it. The published height of 72.3 m stays in `STARSHIP.V3`, for the silhouettes and the facts.

Super Heavy is in since 1 January 2027. When one of its files is missing, the booster built in code is drawn, at the same heights.

The one IXORA mark on each hull is drawn by the shader, in dark ink on bare steel (`HULL` in `stage.js`), so it is not in the pictures.

The pictures go from new to flown between the separation and the landing burn. Full-size pictures come under 220 m and are given back beyond 450 m.

## Flights as they went (`src/launch/outcome.js`)

Launch Library gives a flight's **plan** and a bare result. A replay drawn from the plan alone showed Flight 15's booster caught although it was lost at sea. So every integrated Starship flight has a record in `outcome.js`: the events as they came, how the booster and the ship each ended (caught, set down on the sea, hit the sea, lost), and one sentence that tells it. `asFlown(launch)` lays the record over the launch where the data comes in (`archive.js`, `sky/launches.ts`); the path, the near view, the drum, the panel and the texts all follow from that.

- **After every Starship flight, add its record** (the key is the UTC date of liftoff). Until then the replay shows the plan, except that a booster whose landing is marked as failed is never drawn on the tower.
- Event times are as reported. What no source gives is marked "est." in the file; the path between events is always an estimate, and the panel says so.
- Flights 1 to 11 were older, smaller Starships. They are drawn with today's model, and the panel says that too.
- Other rockets have no records. A failed one says that the replay shows the plan, not what happened.
- `test/outcome.test.js` checks where and how each of the sixteen ends.
