# R&C siting check: Lot 1 (#8) Powell Street, Reservoir

Open `index.html` in a browser. It is one self-contained file (vanilla JS and SVG, no build step to run it, no network calls) and works offline.

It tests whether the three lodged Reports and Consents (Reg 79 side and rear setbacks, Reg 80 garage wall on the boundary, Reg 81 daylight to No. 10's windows) still cover the house when it is moved on the lot, and whether Reg 74 (front setback) is triggered. Drag the house, use the arrow keys, or type an east/north offset in mm. The plan position (Rev 02, 14/10/26) is the lodged baseline.

Three options sit alongside the move:

- **Extra site cut.** Lowers the house by a set amount, which takes that much off every wall height above natural ground level.
- **Garage width.** Makes the garage narrower (external width 5,842 mm on the plans, up to 2,151 mm off). From the boundary side, the garage boundary wall moves off the boundary by that amount, so Reg 80 stops applying once it is more than 200 mm off and Reg 79 and Reg 81 are re-tested at the new distance. From the house side, the boundary wall stays put and nothing changes. The Summary tab shows the narrowing needed to clear each regulation. Only the garage moves. Internal width and door width are not on the plans and are not checked.
- **Flip house.** Mirrors the whole house left to right so the garage and its boundary wall are on the east boundary. The east neighbour (No. 6B) is read from the sheet 1 survey, with 13 windows modelled, and both layouts are tested against No. 10 and No. 6B. Nothing lodged applies to the flipped layout, so anything that fails shows as needing a new R&C.

Indicative only. Darebin decides the R&C, and the building surveyor and the builder confirm. It is not legal or surveying advice.

## Files

| Path | What it is |
| --- | --- |
| `index.html` | The shipped page. Built from `src/` and `data/`. |
| `src/engine.js` | Pure check logic (setbacks, Standard A2-3, Reg 80, Reg 81 arc and light court, status against the baseline). |
| `src/template.html` | Page markup, styles and drawing code. |
| `data/regulations.json` | Building Regulations 2018 Version 032 text for Regs 74, 79, 79A, 80, 81, verbatim, with source URLs, in-force date and fetch date. Version 031 text kept alongside. |
| `data/vpp.json` | VPP cl 54.02-1 (Table A2-1) and 54.02-3 (Standard A2-3), verbatim, from the PDF supplied. |
| `data/austlii-crosscheck.json` | The AustLII wording of Regs 5(1), 74, 79, 80 and 81, read from a spreadsheet the user supplied (AustLII itself blocks automated requests), compared word for word with the Version 032 text. 29 provisions, no differences. |
| `data/plan-503180.json` | Dimensions read from the 503180 contract plans (including the No. 10 and No. 6B survey linework and windows), each with its source and a status (printed, traced, derived, assumed, missing). |
| `tests/checks.test.js` | Unit tests with worked values. |
| `tools/build.js` | Assembles `index.html`. |

## Commands

```bash
node tools/build.js          # rebuild index.html after editing src/ or data/
node --test tests/checks.test.js
```

Edit a dimension in `data/plan-503180.json`, or a threshold in the page's Inputs tab (overrides are flagged).
