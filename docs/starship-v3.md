# Starship V3 in the near view

The ship and booster are built in code (`src/close/vehicle.js`) from the measurements below. Nothing is downloaded for them and no third-party model is used. The tower is still the CGTrader model in `public/models/starbase.bin`.

| What | Figure | How sure |
|---|---|---|
| Booster height, ship height | 72.3 m, 52.1 m (124.4 m stacked) | Published |
| Diameter | 9 m | Published |
| Grid fins | 3, about 50% larger than V2's, lower on the booster; the catch points are on them | Published (SpaceX, 12 May 2026) |
| Grid fin layout | 90 / 90 / 180 degrees; two on the sides, one opposite the tower | Reported |
| Hot stage | Built in, about 4 m tall, open truss | Reported; 40 struts estimated |
| Engines | 33 (3, 10, 20) and 6 (3 sea-level, 3 vacuum) | Reported; ring radii estimated |
| Nose length, flap shapes and hinges, tile line, payload slot, pins, chines, raceways, docking drogues | see `SHIP`, `BOOSTER` and the builders | Estimated from photographs, about half a metre |

Sources: SpaceX updates (12 May 2026), Wikipedia (SpaceX Super Heavy; SpaceX Starship), and the photo measurements collected in `dimensions.md` of the `spacecraft-models/starship` project on GitHub. Only its figures were used, not its models or code.

Frame: +Y up, belly (heat shield) -Z, lee side +Z, flaps and catch fins on ±X. On the pad the lee side faces the tower.
