# The near stage: ship and booster up close

What you see when you fly to a Starship in the replay. Code: `src/close/near/`, models: `public/models/near/`.

| File | What it does |
| --- | --- |
| `parts.js` | What every moving part does at one moment: each engine's thrust, heat, tilt and last flare, the flaps, the grid fins, the payload door, and what the air does (glow, fog). Pure and tested. Knows nothing about drawing |
| `stage.js` | Draws one craft at its own scale in metres and sets the picture into the globe's view at the right depth. Picks the level of detail and gives up detail when frames come late |
| `ship.js`, `engines3d.js` | The finished ship, the two Raptors, and the booster built in code (`vehicle.js`) until its model is finished |
| `flame.js` | One jet per engine, and the shared plume below them |
| `air.js` | Fog near the speed of sound, plasma on the way home |
| `smoke.js` | Clouds at the pad and at the catch, cold gas, the vent before the flip |

Rules:

- **Everything follows from the flight time.** No effect remembers anything, so the clock can be dragged both ways and nothing moves while it stands still.
- **It is an estimate, never telemetry.** SpaceX does not publish what engines, flaps and fins do. The movements are what the published plan would ask for, checked against the webcast of Flight 16. Don't label them as real or live.
- **Until the models have arrived, or if they can't be loaded, the simple ship is drawn** (`vehicle.js`, `plume.js`).
- Small pictures come first; the full ones only on computers, and only when the camera is close. The models are fetched when a craft is first near, never at the start of the app.
- The ship's file format is described in its `ship.mesh.json`: parts with pivots and axes, three levels of detail. The finished Super Heavy uses the same format.
