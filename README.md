# Matilda – shadow preview for Lot 1 (#8) Powell Street, Reservoir

A single-page tool that shows how the new build's shadow lands on the neighbours (No.10 to the west, No.6B to the east), and lets you change the front setback and site cut, or flip the house, to see what that does.

Open `index.html` in a browser. It's self-contained (no server, no internet needed).

## What you can do

- **Front setback** slider, 6.0 m (council minimum) to 16 m. The whole house slides, so the rear setback changes with it. The contract position (9.54 m to the main wall) is the starting point and snaps back when you drag near it.
- **Site cut** slider, platform RL 89.8 to 91.2. Contract is 90.60 (finished floor 90.985, 385 mm slab).
- **Flip the house** (mirror left/right, garage moves to the No.6B side).
- **Raise side and rear fences to 1.8 m.**
- **Date and time** (22 Sep is the builder's test date; solstices and equinoxes are there for comparison). Times are AEST, no daylight saving.
- **Compare against** the existing house (the builder's method) or a vacant lot.
- Plan view and 3D view (orbit, zoom, camera presets). Snapshot image and copy-summary buttons.

Results shown for each option, next to the contract design:

- Extra shadow on No.10's recreational private open space (RPOS), hour by hour 9am to 3pm, plus sun gained where the existing house's shadow goes away.
- Percentage of the RPOS in sun, and the largest sunny parcel that is at least 3 m wide (the builder's sheets test 40 m² or 75%).
- Direct-sun hours (9am to 3pm) on No.10's east windows, No.10's solar panels and No.6B's west-facing windows.

## How it's built

| Path | What it is |
|---|---|
| `tools/extract_scene.py` | Reads the builder's overshadow PDF (vector geometry) and writes `data/scene.json`. Page coordinates are converted to local metres (E/N, true north up, origin at the lot's front-west corner, RL in m AHD). |
| `data/scene.json` | Lot, survey spot levels, No.10 / No.6B / existing No.8 massing, windows, panels, fences, and the proposed house parts. |
| `src/engine.js` | NOAA solar position, ground surface from the survey spot levels, hip-roof mesh generator, ray-cast shadow test, RPOS and window/panel metrics. |
| `src/app.js`, `src/template.html` | The interface. |
| `tools/build.js` | Inlines Three.js (`vendor/`), the scene, engine and app into `index.html`. Run `node tools/build.js`. |
| `tools/validate.js` | Checks the engine against the builder's published numbers: `node tools/validate.js existing`. |

Regenerate the scene (needs PyMuPDF and shapely):

```bash
python3 -I tools/extract_scene.py path/to/ShadowDiagram.pdf data/scene.json
node tools/build.js
```

## How far to trust it

Checked against the builder's sheets for No.10 (22 Sep, existing house as the starting point):

| | This model | Builder |
|---|---|---|
| Sun azimuth 9am to 3pm | within 1 degree of the sheets' compass | |
| Extra shadow on RPOS, 9am | 0.50 m² | 0.50 m² |
| Extra shadow on RPOS, 10am | 0.00 m² | 0.00 m² |
| Shadow already on RPOS, 9am | 45.6 m² | 58.8 m² |
| Shadow already on RPOS, 10am | 31.0 m² | 50.0 m² |

The extra-shadow figures match. The shadow that is already there is lower than the builder's because trees and some outbuildings aren't modelled, so the "in sun" percentages read a little high. Treat the added and gained figures as the reliable ones.

Not modelled: trees, retaining walls and batters, fence steps, changes to neighbours since the survey. No.6B and No.6A are simplified blocks and No.6B's window positions are approximate. No.6B's RPOS isn't marked on the builder's sheets, so there is no RPOS result for it.

The wording of the Reg 83 test follows the builder's sheets. I couldn't reach the legislation from the build environment, so check the exact wording before relying on it. This is a planning aid, not a replacement for the shadow diagrams a building surveyor or council will want.
